import React, { useState } from 'react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { Select } from './ui/Select';
import { Input } from './ui/Input';
import { collection, query, where, getDocs, orderBy } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import { format, startOfDay, endOfDay, startOfMonth, endOfMonth, subDays, startOfWeek, endOfWeek } from 'date-fns';
import * as XLSX from 'xlsx';
import { Download, Loader2, Calendar, FileSpreadsheet } from 'lucide-react';

interface ExportReturnLogsDialogProps {
  isOpen: boolean;
  onClose: () => void;
  department?: string;
}

type TimePeriod = 'today' | 'yesterday' | 'this-week' | 'this-month' | 'custom';

export function ExportReturnLogsDialog({ isOpen, onClose, department }: ExportReturnLogsDialogProps) {
  const [period, setPeriod] = useState<TimePeriod>('today');
  const [startDate, setStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async () => {
    setIsExporting(true);
    try {
      let start: Date;
      let end: Date = endOfDay(new Date());

      switch (period) {
        case 'today':
          start = startOfDay(new Date());
          break;
        case 'yesterday':
          start = startOfDay(subDays(new Date(), 1));
          end = endOfDay(subDays(new Date(), 1));
          break;
        case 'this-week':
          start = startOfWeek(new Date());
          end = endOfWeek(new Date());
          break;
        case 'this-month':
          start = startOfMonth(new Date());
          end = endOfMonth(new Date());
          break;
        case 'custom':
          start = startOfDay(new Date(startDate));
          end = endOfDay(new Date(endDate));
          break;
        default:
          start = startOfDay(new Date());
      }

      let q = query(
        collection(db, 'return_logs'),
        where('timestamp', '>=', start.toISOString()),
        where('timestamp', '<=', end.toISOString()),
        orderBy('timestamp', 'desc')
      );

      if (department) {
        q = query(
          collection(db, 'return_logs'),
          where('department', '==', department),
          where('timestamp', '>=', start.toISOString()),
          where('timestamp', '<=', end.toISOString()),
          orderBy('timestamp', 'desc')
        );
      }

      const snapshot = await getDocs(q);
      const data = snapshot.docs.map(doc => {
        const d = doc.data();
        return {
          'Timestamp': format(new Date(d.timestamp), 'yyyy-MM-dd HH:mm:ss'),
          'Tracking ID': d.tracking_id || 'N/A',
          'Item Name': d.item_name,
          'Department': d.department || 'N/A',
          'Condition': d.condition,
          'Sent By': d.sent_by_name || 'N/A',
          'Rejected By': d.reported_by_name || 'N/A',
          'Notes': d.notes || ''
        };
      });

      if (data.length === 0) {
        alert('No return logs found for the selected period.');
        return;
      }

      const worksheet = XLSX.utils.json_to_sheet(data);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Return Logs');
      
      // Generate filename
      const filename = `SteriFlow_ReturnLogs_${format(start, 'yyyyMMdd')}_to_${format(end, 'yyyyMMdd')}.xlsx`;
      
      XLSX.writeFile(workbook, filename);
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'return_logs');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Export Return Logs">
      <div className="space-y-6">
        <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg border border-blue-100">
          <div className="p-2 bg-white rounded-md shadow-sm">
            <FileSpreadsheet className="h-5 w-5 text-medical-blue" />
          </div>
          <div>
            <p className="text-sm font-medium text-medical-blue">Excel Export</p>
            <p className="text-xs text-blue-600/80">Download return & damage logs as .xlsx file</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
              <Calendar className="h-4 w-4 text-gray-400" />
              Select Time Period
            </label>
            <Select
              value={period}
              onChange={(e) => setPeriod(e.target.value as TimePeriod)}
            >
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="this-week">This Week</option>
              <option value="this-month">This Month</option>
              <option value="custom">Custom Date Range</option>
            </Select>
          </div>

          {period === 'custom' && (
            <div className="grid grid-cols-2 gap-4 p-4 bg-gray-50 rounded-lg border border-gray-100 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Start Date</label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-white"
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">End Date</label>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="bg-white"
                />
              </div>
            </div>
          )}
        </div>

        <div className="pt-4 flex justify-end gap-3 border-t border-gray-100">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button 
            onClick={handleExport} 
            disabled={isExporting}
            className="flex items-center gap-2 bg-medical-blue hover:bg-blue-700 shadow-md shadow-blue-200"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                Download Excel
              </>
            )}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

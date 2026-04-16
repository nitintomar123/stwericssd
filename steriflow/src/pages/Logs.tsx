import React, { useEffect, useState } from 'react';
import { collection, query, onSnapshot, orderBy, limit } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/Table';
import { format } from 'date-fns';
import { Search, Activity, Download } from 'lucide-react';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { useAuthStore } from '../store/useAuthStore';
import { ExportLogsDialog } from '../components/ExportLogsDialog';

export default function Logs() {
  const [logs, setLogs] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
  const { profile } = useAuthStore();

  const canExport = profile?.role === 'Admin' || profile?.role === 'Manager' || profile?.role === 'Incharge';

  useEffect(() => {
    const q = query(collection(db, 'logs'), orderBy('timestamp', 'desc'), limit(100));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setLogs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'logs'));
    return () => unsubscribe();
  }, []);

  const filteredLogs = logs.filter(log => 
    log.user_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    log.action?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    log.details?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-medical-blue flex items-center gap-2">
            <Activity className="h-6 w-6" /> Activity Logs
          </h1>
          <p className="text-gray-500">Searchable system audit trail for Managers and Incharge</p>
        </div>
        <div className="flex items-center gap-3">
          {canExport && (
            <Button 
              variant="outline" 
              className="flex items-center gap-2 border-medical-blue text-medical-blue hover:bg-blue-50"
              onClick={() => setIsExportDialogOpen(true)}
            >
              <Download className="h-4 w-4" />
              Export
            </Button>
          )}
          <div className="relative w-full md:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input 
              placeholder="Search logs..." 
              className="pl-9"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <table className="medical-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>User</th>
              <th>Action</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.map((log) => (
              <TableRow key={log.id}>
                <TableCell className="whitespace-nowrap text-gray-500">
                  {format(new Date(log.timestamp), 'MMM dd, yyyy HH:mm:ss')}
                </TableCell>
                <TableCell className="font-bold text-gray-900">{log.user_name}</TableCell>
                <TableCell>
                  <span className="px-2 py-1 rounded-full text-[10px] font-bold uppercase bg-blue-50 text-medical-blue border border-blue-100">
                    {log.action}
                  </span>
                </TableCell>
                <TableCell className="text-gray-600 text-sm">{log.details}</TableCell>
              </TableRow>
            ))}
            {filteredLogs.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center py-12 text-gray-500">
                  No activity logs found matching your search.
                </TableCell>
              </TableRow>
            )}
          </tbody>
        </table>
      </div>

      <ExportLogsDialog 
        isOpen={isExportDialogOpen} 
        onClose={() => setIsExportDialogOpen(false)} 
      />
    </div>
  );
}

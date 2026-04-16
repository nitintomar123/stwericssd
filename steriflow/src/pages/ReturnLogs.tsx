import React, { useEffect, useState } from 'react';
import { collection, query, onSnapshot, addDoc, doc, setDoc, orderBy, where } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuthStore, DEPARTMENTS } from '../store/useAuthStore';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/Table';
import { Plus, Download, FileSpreadsheet } from 'lucide-react';
import { ExportReturnLogsDialog } from '../components/ExportReturnLogsDialog';

export default function ReturnLogs() {
  const { profile } = useAuthStore();
  const [returnLogs, setReturnLogs] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  
  const [newReturn, setNewReturn] = useState({
    request_id: '',
    tracking_id: '',
    item_id: '',
    item_name: '',
    department: '',
    condition: 'Normal',
    notes: '',
    sent_by_name: ''
  });

  useEffect(() => {
    if (!profile) return;

    // Fetch return logs
    let q = query(collection(db, 'return_logs'), orderBy('timestamp', 'desc'));
    
    // If department user, only show their logs
    if (DEPARTMENTS.includes(profile.role as any)) {
      q = query(
        collection(db, 'return_logs'), 
        where('department', '==', profile.role),
        orderBy('timestamp', 'desc')
      );
    }

    const unsubscribe = onSnapshot(q, (snapshot) => {
      // Filter out old logs without tracking_id and hide rejected items as requested
      setReturnLogs(snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as any))
        .filter(log => log.tracking_id && log.condition !== 'Rejected')
      );
    }, (error) => handleFirestoreError(error, OperationType.GET, 'return_logs'));

    // Fetch completed requests for the Department user to return
    if (profile && DEPARTMENTS.includes(profile.role as any)) {
      const reqQ = query(
        collection(db, 'transactions'), 
        where('department', '==', profile.role),
        where('status', 'in', ['Accepted', 'Used'])
      );
      const unsubscribeReq = onSnapshot(reqQ, (snapshot) => {
        setRequests(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      });
      return () => {
        unsubscribe();
        unsubscribeReq();
      };
    }

    return () => unsubscribe();
  }, [profile]);

  const handleAddReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const docRef = doc(collection(db, 'return_logs'));
      const returnData = {
        id: docRef.id,
        ...newReturn,
        reported_by: profile?.uid,
        reported_by_name: profile?.name,
        timestamp: new Date().toISOString()
      };
      await setDoc(docRef, returnData);
      
      await addDoc(collection(db, 'logs'), {
        action: 'Reported Return',
        details: `Reported return for ${newReturn.item_name} with condition: ${newReturn.condition}`,
        user_uid: profile?.uid,
        user_name: profile?.name,
        employee_id: profile?.employee_id,
        timestamp: new Date().toISOString()
      });

      setIsAddModalOpen(false);
      setNewReturn({
        request_id: '', 
        tracking_id: '',
        item_id: '', 
        item_name: '', 
        department: '',
        condition: 'Normal', 
        notes: '',
        sent_by_name: ''
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'return_logs');
    }
  };

  const isDepartment = profile && DEPARTMENTS.includes(profile.role as any);
  const isCSSD = profile && ['Admin', 'Manager', 'Incharge', 'Staff'].includes(profile.role as any);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Return & Damage Logs</h1>
          <p className="text-gray-500">Track returned items and report damages</p>
        </div>
        <div className="flex gap-2">
          <Button 
            variant="outline" 
            onClick={() => setIsExportModalOpen(true)}
            className="gap-2 border-medical-blue text-medical-blue hover:bg-blue-50"
          >
            <Download className="h-4 w-4" /> Export Excel
          </Button>
          {isDepartment && (
            <Button onClick={() => setIsAddModalOpen(true)} className="gap-2 bg-medical-blue">
              <Plus className="h-4 w-4" /> Report Return
            </Button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tracking ID</TableHead>
              <TableHead>Item / Set</TableHead>
              <TableHead>Department</TableHead>
              <TableHead>Condition</TableHead>
              <TableHead>Sent By</TableHead>
              <TableHead>Rejected By</TableHead>
              <TableHead>Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {returnLogs.map((log) => (
              <TableRow key={log.id}>
                <TableCell className="font-mono text-xs font-bold text-medical-blue">
                  {log.tracking_id || 'N/A'}
                </TableCell>
                <TableCell className="font-medium">{log.item_name}</TableCell>
                <TableCell>{log.department || 'N/A'}</TableCell>
                <TableCell>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                    log.condition === 'Normal' ? 'bg-green-100 text-green-800' :
                    log.condition === 'Damaged' ? 'bg-red-100 text-red-800' :
                    'bg-yellow-100 text-yellow-800'
                  }`}>
                    {log.condition}
                  </span>
                </TableCell>
                <TableCell>{log.sent_by_name || 'N/A'}</TableCell>
                <TableCell>{log.reported_by_name}</TableCell>
                <TableCell className="text-xs text-gray-500">
                  {log.timestamp ? new Date(log.timestamp).toLocaleString() : 'N/A'}
                </TableCell>
              </TableRow>
            ))}
            {returnLogs.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-gray-500">
                  No return logs found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Modal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} title="Report Return / Damage">
        <form onSubmit={handleAddReturn} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Select Completed Request</label>
            <Select 
              required 
              value={newReturn.request_id} 
              onChange={e => {
                const req = requests.find(r => r.id === e.target.value);
                if (req) {
                  setNewReturn({
                    ...newReturn, 
                    request_id: req.id, 
                    tracking_id: req.tracking_id || '',
                    item_id: req.id, 
                    item_name: req.set_name,
                    department: req.department,
                    sent_by_name: req.requested_by_name
                  });
                }
              }}
            >
              <option value="">Select a request...</option>
              {requests.map(req => (
                <option key={req.id} value={req.id}>
                  {req.set_name} (ID: {req.tracking_id || 'N/A'}) - {req.timestamp ? new Date(req.timestamp).toLocaleDateString() : 'N/A'}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Condition</label>
            <Select value={newReturn.condition} onChange={e => setNewReturn({...newReturn, condition: e.target.value})}>
              <option value="Normal">Normal</option>
              <option value="Damaged">Damaged</option>
              <option value="Missing">Missing</option>
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes (Optional)</label>
            <Input 
              value={newReturn.notes} 
              onChange={e => setNewReturn({...newReturn, notes: e.target.value})} 
              placeholder="Describe any damage or missing items..."
            />
          </div>
          <div className="pt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsAddModalOpen(false)}>Cancel</Button>
            <Button type="submit">Submit Report</Button>
          </div>
        </form>
      </Modal>
      <ExportReturnLogsDialog 
        isOpen={isExportModalOpen} 
        onClose={() => setIsExportModalOpen(false)} 
        department={isDepartment ? profile?.role : undefined}
      />
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { collection, query, onSnapshot, where, orderBy, doc, updateDoc, addDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuthStore } from '../store/useAuthStore';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Clock, CheckCircle, Truck, AlertCircle, ArrowDownToLine, Check, X, ClipboardList, User, Package } from 'lucide-react';
import { format } from 'date-fns';
import { Modal } from '../components/ui/Modal';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/Table';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { cn } from '../lib/utils';

export default function DepartmentDashboard() {
  const { profile } = useAuthStore();
  const [requests, setRequests] = useState<any[]>([]);
  const [receivedItems, setReceivedItems] = useState<any[]>([]);
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [isUsageModalOpen, setIsUsageModalOpen] = useState(false);
  const [isAcceptSuccessModalOpen, setIsAcceptSuccessModalOpen] = useState(false);
  const [usageData, setUsageData] = useState({ doctor_name: '', patient_name: '' });

  useEffect(() => {
    if (!profile) return;
    const q = query(collection(db, 'transactions'), where('requested_by', '==', profile.uid), orderBy('timestamp', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setRequests(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'transactions'));

    return () => {
      unsubscribe();
    };
  }, [profile]);

  const stats = {
    pending: requests.filter(r => r.status === 'Pending').length,
    inProgress: requests.filter(r => ['Received', 'Washing', 'Assembling', 'Packaging', 'Sterilizing'].includes(r.status)).length,
    ready: requests.filter(r => ['Ready', 'Issued', 'Dispatched'].includes(r.status)).length,
    rejected: requests.filter(r => r.status === 'Rejected').length,
    pendingAck: requests.filter(r => r.status === 'Accepted').length,
  };

  const handleAccept = async (item: any) => {
    try {
      await updateDoc(doc(db, 'transactions', item.id), {
        status: 'Accepted',
        accepted_by: profile?.uid,
        accepted_by_name: profile?.name,
        accepted_timestamp: new Date().toISOString()
      });

      await addDoc(collection(db, 'logs'), {
        action: 'Accepted Items',
        details: `${profile?.role} accepted ${item.set_name}`,
        user_uid: profile?.uid,
        user_name: profile?.name,
        employee_id: profile?.employee_id,
        timestamp: new Date().toISOString()
      });

      setSelectedItem(item);
      setIsAcceptSuccessModalOpen(true);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `transactions/${item.id}`);
    }
  };

  const handleAcknowledge = async () => {
    if (!usageData.doctor_name || !usageData.patient_name) {
      alert("Please fill in both Doctor and Patient names.");
      return;
    }

    try {
      await updateDoc(doc(db, 'transactions', selectedItem.id), {
        status: 'Used',
        usage_doctor: usageData.doctor_name,
        usage_patient: usageData.patient_name,
        used_by: profile?.uid,
        used_by_name: profile?.name,
        used_timestamp: new Date().toISOString()
      });

      await addDoc(collection(db, 'logs'), {
        action: 'Acknowledged Usage',
        details: `${selectedItem.set_name} used by Dr. ${usageData.doctor_name} for patient ${usageData.patient_name}`,
        user_uid: profile?.uid,
        user_name: profile?.name,
        employee_id: profile?.employee_id,
        timestamp: new Date().toISOString()
      });

      setIsUsageModalOpen(false);
      setIsViewModalOpen(false);
      setUsageData({ doctor_name: '', patient_name: '' });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `transactions/${selectedItem.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{profile?.role} Dashboard</h1>
        <p className="text-gray-500">Welcome back, {profile?.name}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardContent className="p-6 flex items-center space-x-4">
            <div className="p-3 bg-yellow-100 text-yellow-600 rounded-full">
              <Clock className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Pending Requests</p>
              <h3 className="text-2xl font-bold text-gray-900">{stats.pending}</h3>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-6 flex items-center space-x-4">
            <div className="p-3 bg-blue-100 text-blue-600 rounded-full">
              <ArrowDownToLine className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">In Progress</p>
              <h3 className="text-2xl font-bold text-gray-900">{stats.inProgress}</h3>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 flex items-center space-x-4">
            <div className="p-3 bg-green-100 text-green-600 rounded-full">
              <CheckCircle className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Ready</p>
              <h3 className="text-2xl font-bold text-gray-900">{stats.ready}</h3>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 flex items-center space-x-4">
            <div className="p-3 bg-red-100 text-red-600 rounded-full">
              <X className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Rejected</p>
              <h3 className="text-2xl font-bold text-gray-900">{stats.rejected}</h3>
            </div>
          </CardContent>
        </Card>

        <Card className="border-medical-blue bg-blue-50/30">
          <CardContent className="p-6 flex items-center space-x-4">
            <div className="p-3 bg-medical-blue text-white rounded-full">
              <ClipboardList className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Pending Ack</p>
              <h3 className="text-2xl font-bold text-medical-blue">{stats.pendingAck}</h3>
            </div>
          </CardContent>
        </Card>
      </div>

      {stats.pendingAck > 0 && (
        <div className="bg-medical-blue/10 border border-medical-blue/20 p-4 rounded-lg flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-medical-blue" />
            <div>
              <p className="font-bold text-medical-blue">Action Required: Pending Acknowledgements</p>
              <p className="text-sm text-gray-600">You have {stats.pendingAck} items that need usage acknowledgement.</p>
            </div>
          </div>
          <Button size="sm" className="bg-medical-blue" onClick={() => {
            const firstAck = requests.find(r => r.status === 'Accepted');
            if (firstAck) {
              setSelectedItem(firstAck);
              setIsUsageModalOpen(true);
            }
          }}>Acknowledge Now</Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6">
        <Card className="overflow-hidden border-none shadow-lg">
          <CardHeader className="bg-white border-b border-gray-100 pb-6">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-xl font-bold text-gray-900">Request Tracking</CardTitle>
                <p className="text-sm text-gray-500 mt-1">Monitor the status of your CSSD requests</p>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-widest bg-gray-50 px-3 py-1.5 rounded-full border border-gray-100">
                <Clock className="h-3 w-3" /> Live Tracking
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-gray-50 max-h-[600px] overflow-y-auto no-scrollbar">
              {requests.map(req => (
                <div key={req.id} className="group p-6 hover:bg-gray-50 transition-all duration-300">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <div className="flex flex-col">
                          <h4 className="font-black text-gray-900 text-lg">{req.set_name}</h4>
                          <span className="text-[10px] font-bold text-medical-blue">ID: {req.tracking_id || 'N/A'}</span>
                        </div>
                        <span className={cn(
                          "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest shadow-sm",
                          req.status === 'Pending' ? 'bg-yellow-100 text-yellow-800' :
                          req.status === 'Received' ? 'bg-blue-100 text-blue-800' :
                          req.status === 'Rejected' ? 'bg-red-100 text-red-800' :
                          req.status === 'Ready' ? 'bg-green-100 text-green-800' :
                          req.status === 'Dispatched' ? 'bg-indigo-100 text-indigo-800' :
                          'bg-purple-100 text-purple-800'
                        )}>
                          {req.status}
                        </span>
                      </div>
                      
                      {/* Modern Progress Bar */}
                      <div className="mt-4 space-y-2">
                        <div className="flex justify-between text-[10px] font-bold text-gray-400 uppercase tracking-tighter">
                          <span>Request Sent</span>
                          <span>CSSD Processing</span>
                          <span>Ready</span>
                          <span>Usage</span>
                        </div>
                        <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden flex">
                          <div className={cn(
                            "h-full transition-all duration-1000",
                            req.status === 'Pending' ? 'w-1/4 bg-yellow-400' :
                            ['Received', 'Washing', 'Assembling', 'Packaging', 'Sterilizing'].includes(req.status) ? 'w-1/2 bg-blue-500' :
                            ['Ready', 'Issued', 'Dispatched'].includes(req.status) ? 'w-3/4 bg-indigo-500' :
                            ['Accepted', 'Used'].includes(req.status) ? 'w-full bg-medical-success' :
                            req.status === 'Rejected' ? 'w-full bg-red-500' : 'w-0'
                          )} />
                        </div>
                      </div>

                      <div className="flex items-center gap-4 mt-4 text-xs font-bold text-gray-400 uppercase">
                        <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {req.timestamp ? format(new Date(req.timestamp), 'MMM dd, HH:mm') : 'N/A'}</span>
                        <span className="h-1 w-1 bg-gray-300 rounded-full" />
                        <span className="flex items-center gap-1"><Package className="h-3 w-3" /> {req.set_quantity || 1} {req.is_set ? 'Sets' : 'Items'}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {req.status === 'Dispatched' && (
                        <Button size="sm" onClick={() => handleAccept(req)} className="bg-medical-success hover:bg-green-700 rounded-xl px-6 font-bold shadow-lg shadow-green-100">Accept Items</Button>
                      )}
                      {req.status === 'Accepted' && (
                        <Button size="sm" onClick={() => { setSelectedItem(req); setIsUsageModalOpen(true); }} className="bg-medical-blue hover:bg-blue-700 rounded-xl px-6 font-bold shadow-lg shadow-blue-100">Acknowledge Usage</Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => { setSelectedItem(req); setIsViewModalOpen(true); }} className="rounded-xl border-gray-200 font-bold hover:bg-gray-50">View Details</Button>
                    </div>
                  </div>
                </div>
              ))}

              {requests.length === 0 && (
                <div className="py-20 flex flex-col items-center justify-center text-center">
                  <div className="h-20 w-20 bg-gray-50 rounded-full flex items-center justify-center text-gray-200 mb-4">
                    <Truck className="h-10 w-10" />
                  </div>
                  <h3 className="text-lg font-bold text-gray-900">No requests found</h3>
                  <p className="text-sm text-gray-500 max-w-xs mt-1">Your department's CSSD requests will appear here.</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Modal isOpen={isViewModalOpen} onClose={() => setIsViewModalOpen(false)} title="Request Details" className="max-w-4xl">
        {selectedItem && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 bg-gray-50 p-4 rounded-lg">
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold">Set / Item Name</p>
                <p className="font-bold text-medical-blue">{selectedItem.set_name}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold">Tracking ID</p>
                <p className="font-bold text-medical-blue">{selectedItem.tracking_id || 'N/A'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold">Status</p>
                <p className="font-medium">{selectedItem.status}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold">Quantity</p>
                <p className="font-medium">{selectedItem.set_quantity || 1} {selectedItem.is_set ? 'Sets' : 'Items'}</p>
              </div>
              {selectedItem.status === 'Rejected' && (
                <div className="col-span-full bg-red-50 p-3 rounded border border-red-100">
                  <p className="text-xs text-red-500 uppercase font-bold">Rejection Reason</p>
                  <p className="text-red-700 font-medium">{selectedItem.rejection_remark}</p>
                  <p className="text-[10px] text-red-400 mt-1">Rejected by {selectedItem.rejected_by_name} on {selectedItem.rejected_timestamp ? format(new Date(selectedItem.rejected_timestamp), 'PPp') : 'N/A'}</p>
                </div>
              )}
              {selectedItem.machine_id && (
                <div>
                  <p className="text-xs text-gray-500 uppercase font-bold">Machine ID</p>
                  <p className="font-medium">{selectedItem.machine_id}</p>
                </div>
              )}
            </div>

            {selectedItem.items && (
              <div>
                <h3 className="font-bold text-gray-900 mb-3">Item Status List</h3>
                <div className="border rounded-lg overflow-hidden max-h-[400px] overflow-y-auto no-scrollbar">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">S.No</TableHead>
                        <TableHead>Item Name</TableHead>
                        <TableHead className="text-center">Expected Qty</TableHead>
                        <TableHead className="text-center">Verification</TableHead>
                        <TableHead>Remark</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedItem.items.map((item: any, idx: number) => (
                        <TableRow key={idx}>
                          <TableCell className="text-center text-xs text-gray-400 font-mono">{idx + 1}</TableCell>
                          <TableCell className="font-medium">{item.item_name}</TableCell>
                          <TableCell className="text-center">{item.expected_quantity}</TableCell>
                          <TableCell className="text-center">
                            <span className={cn(
                              "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold",
                              item.status === 'OK' ? "text-medical-success bg-green-50" :
                              item.status === 'Missing' ? "text-medical-danger bg-red-50" :
                              item.status === 'Damaged' ? "text-medical-warning bg-yellow-50" :
                              "text-gray-500 bg-gray-50"
                            )}>
                              {item.status || 'Pending'}
                            </span>
                          </TableCell>
                          <TableCell className="text-sm text-gray-600">
                            {item.remark || '-'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-4 border-t">
              {selectedItem.status === 'Dispatched' && (
                <Button onClick={() => handleAccept(selectedItem)} className="bg-medical-success hover:bg-green-700">Accept Items</Button>
              )}
              {selectedItem.status === 'Accepted' && (
                <Button onClick={() => setIsUsageModalOpen(true)} className="bg-medical-blue hover:bg-blue-700">Acknowledge Usage</Button>
              )}
              <Button onClick={() => setIsViewModalOpen(false)} className="bg-medical-blue">Close</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={isUsageModalOpen} onClose={() => setIsUsageModalOpen(false)} title="Usage Acknowledgement">
        <div className="space-y-4">
          <div className="bg-blue-50 p-4 rounded-lg border border-blue-100">
            <h4 className="font-bold text-blue-900">{selectedItem?.set_name}</h4>
            <p className="text-sm text-blue-700">Accepted by {selectedItem?.accepted_by_name} on {selectedItem?.accepted_timestamp ? format(new Date(selectedItem.accepted_timestamp), 'PPp') : 'N/A'}</p>
          </div>
          
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700">Doctor Name</label>
            <div className="relative">
              <User className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <Input 
                placeholder="Enter Doctor's Name" 
                className="pl-10"
                value={usageData.doctor_name}
                onChange={(e) => setUsageData({...usageData, doctor_name: e.target.value})}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700">Patient Name / ID</label>
            <div className="relative">
              <ClipboardList className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <Input 
                placeholder="Enter Patient's Name or ID" 
                className="pl-10"
                value={usageData.patient_name}
                onChange={(e) => setUsageData({...usageData, patient_name: e.target.value})}
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button variant="outline" onClick={() => setIsUsageModalOpen(false)}>Cancel</Button>
            <Button onClick={handleAcknowledge} className="bg-medical-blue hover:bg-blue-700 px-8">Confirm Usage</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={isAcceptSuccessModalOpen} onClose={() => setIsAcceptSuccessModalOpen(false)} title="Items Accepted Successfully">
        <div className="space-y-6 text-center py-4">
          <div className="mx-auto w-16 h-16 bg-green-100 text-medical-success rounded-full flex items-center justify-center">
            <Check className="h-10 w-10" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-gray-900">Items Received</h3>
            <p className="text-gray-500 mt-1">You have successfully accepted <b>{selectedItem?.set_name}</b>.</p>
          </div>
          <div className="bg-blue-50 p-4 rounded-lg border border-blue-100 text-left">
            <p className="text-sm text-blue-800 font-medium">Would you like to send the usage acknowledgement now?</p>
            <p className="text-xs text-blue-600 mt-1">This helps CSSD track the clinical lifecycle of the instruments.</p>
          </div>
          <div className="flex flex-col gap-2">
            <Button className="bg-medical-blue w-full" onClick={() => {
              setIsAcceptSuccessModalOpen(false);
              setIsUsageModalOpen(true);
            }}>Send Acknowledgement Now</Button>
            <Button variant="ghost" className="text-gray-500 w-full" onClick={() => setIsAcceptSuccessModalOpen(false)}>Remind Me Later</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

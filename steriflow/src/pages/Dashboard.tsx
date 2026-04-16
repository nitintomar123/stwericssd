import React, { useEffect, useState } from 'react';
import { collection, query, onSnapshot, where, orderBy, doc, updateDoc, addDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Package, AlertTriangle, CheckCircle, Clock, Inbox, ArrowDownToLine, Check, X, ClipboardList, Layers, Truck } from 'lucide-react';
import { cn } from '../lib/utils';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import { format, addDays, isBefore } from 'date-fns';
import { useAuthStore } from '../store/useAuthStore';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/Table';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { Input } from '../components/ui/Input';
import { generateAndDownloadQR } from '../lib/qr-utils';
import { QRScannerModal } from '../components/QRScannerModal';
import { QrCode } from 'lucide-react';

export default function Dashboard() {
  const { profile } = useAuthStore();
  const [stats, setStats] = useState({
    totalItems: 0,
    readyItems: 0,
    expiringSoon: 0,
    expired: 0
  });
  const [alerts, setAlerts] = useState<any[]>([]);
  const [incomingItems, setIncomingItems] = useState<any[]>([]);
  const [dirtyItems, setDirtyItems] = useState<any[]>([]);
  const [washingItems, setWashingItems] = useState<any[]>([]);
  const [assemblingItems, setAssemblingItems] = useState<any[]>([]);
  const [packagingItems, setPackagingItems] = useState<any[]>([]);
  const [sterilizingItems, setSterilizingItems] = useState<any[]>([]);
  const [readyItems, setReadyItems] = useState<any[]>([]);
  const [issuedItems, setIssuedItems] = useState<any[]>([]);
  const [dispatchedItems, setDispatchedItems] = useState<any[]>([]);
  const [acknowledgedItems, setAcknowledgedItems] = useState<any[]>([]);
  
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [isPackingModalOpen, setIsPackingModalOpen] = useState(false);
  const [isSterilizeModalOpen, setIsSterilizeModalOpen] = useState(false);
  const [isQRSuccessModalOpen, setIsQRSuccessModalOpen] = useState(false);
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectionCondition, setRejectionCondition] = useState('Missing');
  const [rejectionRemark, setRejectionRemark] = useState('');
  
  const [itemStatuses, setItemStatuses] = useState<Record<number, string>>({});
  const [itemRemarks, setItemRemarks] = useState<Record<number, string>>({});
  const [packingChecklist, setPackingChecklist] = useState<Record<number, boolean>>({});
  const [machineId, setMachineId] = useState('');
  const [activeTab, setActiveTab] = useState('incoming');

  useEffect(() => {
    const itemsRef = collection(db, 'items');
    const q = query(itemsRef, where('is_active', '==', true));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      let total = 0;
      let ready = 0;
      let expiring = 0;
      let expiredCount = 0;
      const newAlerts: any[] = [];

      const now = new Date();
      const warningThreshold = addDays(now, 7);

      snapshot.forEach((doc) => {
        const data = doc.data();
        total++;
        if (data.status === 'Ready') ready++;

        if (data.expiry_date) {
          const expiryDate = new Date(data.expiry_date);
          if (isBefore(expiryDate, now)) {
            expiredCount++;
            newAlerts.push({ id: doc.id, ...data, alertType: 'expired' });
          } else if (isBefore(expiryDate, warningThreshold)) {
            expiring++;
            newAlerts.push({ id: doc.id, ...data, alertType: 'expiring' });
          }
        }
      });

      setStats({
        totalItems: total,
        readyItems: ready,
        expiringSoon: expiring,
        expired: expiredCount
      });
      setAlerts(newAlerts.sort((a, b) => new Date(a.expiry_date).getTime() - new Date(b.expiry_date).getTime()));
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'items');
    });

    const incomingQ = query(collection(db, 'transactions'), orderBy('timestamp', 'desc'));
    const unsubscribeIncoming = onSnapshot(incomingQ, (snapshot) => {
      const allItems = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setIncomingItems(allItems.filter((i: any) => i.status === 'Pending'));
      setDirtyItems(allItems.filter((i: any) => i.status === 'Received'));
      setWashingItems(allItems.filter((i: any) => i.status === 'Washing'));
      setAssemblingItems(allItems.filter((i: any) => i.status === 'Assembling'));
      setPackagingItems(allItems.filter((i: any) => i.status === 'Packaging'));
      setSterilizingItems(allItems.filter((i: any) => i.status === 'Sterilizing'));
      setReadyItems(allItems.filter((i: any) => i.status === 'Ready'));
      setIssuedItems(allItems.filter((i: any) => i.status === 'Issued'));
      setDispatchedItems(allItems.filter((i: any) => i.status === 'Dispatched'));
      setAcknowledgedItems(allItems.filter((i: any) => i.status === 'Used'));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'transactions'));

    return () => {
      unsubscribe();
      unsubscribeIncoming();
    };
  }, []);

  const openReceiveModal = (item: any) => {
    setSelectedItem(item);
    const initialStatuses: Record<number, string> = {};
    const initialRemarks: Record<number, string> = {};
    item.items?.forEach((_: any, idx: number) => {
      initialStatuses[idx] = 'OK';
      initialRemarks[idx] = '';
    });
    setItemStatuses(initialStatuses);
    setItemRemarks(initialRemarks);
    setIsReceiveModalOpen(true);
  };

  const handleReceive = async () => {
    if (!selectedItem) return;
    
    // Check if all items have a status set
    const allChecked = selectedItem.items?.every((_: any, idx: number) => 
      itemStatuses[idx] && itemStatuses[idx] !== 'Pending'
    );
    
    if (!allChecked) {
      alert("Please check all items before receiving.");
      return;
    }

    try {
      const updatedItemsList = selectedItem.items.map((item: any, idx: number) => ({
        ...item,
        status: itemStatuses[idx],
        remark: itemRemarks[idx] || ''
      }));

      await updateDoc(doc(db, 'transactions', selectedItem.id), {
        status: 'Received',
        received_by: profile?.uid,
        received_by_name: profile?.name,
        received_timestamp: new Date().toISOString(),
        items: updatedItemsList
      });

      await addDoc(collection(db, 'logs'), {
        action: 'Received Items',
        details: `Received ${selectedItem.set_name} from ${selectedItem.department} and marked as dirty`,
        tracking_id: selectedItem.tracking_id || '',
        user_uid: profile?.uid,
        user_name: profile?.name,
        employee_id: profile?.employee_id,
        timestamp: new Date().toISOString()
      });

      // Generate and download QR Code
      await generateAndDownloadQR(selectedItem.tracking_id || selectedItem.id, selectedItem.set_name);

      setIsReceiveModalOpen(false);
      setIsQRSuccessModalOpen(true);
      // Keep selectedItem for the success modal note
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `transactions/${selectedItem.id}`);
    }
  };

  const handleReject = async () => {
    if (!selectedItem) return;
    
    try {
      await updateDoc(doc(db, 'transactions', selectedItem.id), {
        status: 'Rejected',
        rejected_by: profile?.uid,
        rejected_by_name: profile?.name,
        rejection_remark: rejectionRemark,
        rejection_condition: rejectionCondition,
        rejected_timestamp: new Date().toISOString()
      });

      // Add to return logs
      await addDoc(collection(db, 'return_logs'), {
        id: doc(collection(db, 'return_logs')).id,
        request_id: selectedItem.id,
        tracking_id: selectedItem.tracking_id || '',
        item_id: selectedItem.is_set ? selectedItem.set_name : selectedItem.items[0]?.item_name,
        item_name: selectedItem.set_name,
        department: selectedItem.department,
        condition: rejectionCondition,
        notes: rejectionRemark,
        reported_by: profile?.uid,
        reported_by_name: profile?.name,
        sent_by_name: selectedItem.requested_by_name,
        timestamp: new Date().toISOString()
      });

      await addDoc(collection(db, 'logs'), {
        action: 'Rejected Items',
        details: `Rejected ${selectedItem.set_name} from ${selectedItem.department}. Condition: ${rejectionCondition}, Reason: ${rejectionRemark}`,
        user_uid: profile?.uid,
        user_name: profile?.name,
        employee_id: profile?.employee_id,
        timestamp: new Date().toISOString()
      });

      setIsRejectModalOpen(false);
      setIsReceiveModalOpen(false);
      setSelectedItem(null);
      setRejectionRemark('');
      setRejectionCondition('Missing');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `transactions/${selectedItem.id}`);
    }
  };

  const updateStatus = async (item: any, newStatus: string, additionalData: any = {}) => {
    try {
      await updateDoc(doc(db, 'transactions', item.id), {
        status: newStatus,
        ...additionalData,
        [`${newStatus.toLowerCase()}_timestamp`]: new Date().toISOString(),
        [`${newStatus.toLowerCase()}_by`]: profile?.uid,
        [`${newStatus.toLowerCase()}_by_name`]: profile?.name
      });

      await addDoc(collection(db, 'logs'), {
        action: `Moved to ${newStatus}`,
        details: `${item.set_name} moved to ${newStatus}`,
        user_uid: profile?.uid,
        user_name: profile?.name,
        employee_id: profile?.employee_id,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `transactions/${item.id}`);
    }
  };

  const openPackingModal = (item: any) => {
    setSelectedItem(item);
    const initialChecklist: Record<number, boolean> = {};
    item.items?.forEach((_: any, idx: number) => {
      initialChecklist[idx] = true;
    });
    setPackingChecklist(initialChecklist);
    setIsPackingModalOpen(true);
  };

  const handlePackingComplete = async () => {
    if (!selectedItem) return;
    const allPacked = selectedItem.items?.every((_: any, idx: number) => packingChecklist[idx]);
    if (!allPacked) {
      alert("Please check all items before completing packaging.");
      return;
    }

    await updateStatus(selectedItem, 'Packaging', {
      packed_by: profile?.uid,
      packed_by_name: profile?.name
    });
    setIsPackingModalOpen(false);
    setSelectedItem(null);
  };

  const openSterilizeModal = (item: any) => {
    setSelectedItem(item);
    setMachineId('');
    setIsSterilizeModalOpen(true);
  };

  const handleSterilizeStart = async () => {
    if (!machineId) {
      alert("Please enter Machine ID.");
      return;
    }
    await updateStatus(selectedItem, 'Sterilizing', {
      machine_id: machineId
    });
    setIsSterilizeModalOpen(false);
    setSelectedItem(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-medical-blue">CSSD Workflow</h1>
          <p className="text-gray-500">Manage instrument lifecycle and processing</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardContent className="p-6 flex items-center space-x-4">
            <div className="p-3 bg-blue-100 text-medical-blue rounded-lg">
              <Package className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Total Active Items</p>
              <h3 className="text-2xl font-bold text-gray-900">{stats.totalItems}</h3>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 flex items-center space-x-4">
            <div className="p-3 bg-green-100 text-medical-success rounded-lg">
              <CheckCircle className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Ready for Dispatch</p>
              <h3 className="text-2xl font-bold text-gray-900">{stats.readyItems}</h3>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 flex items-center space-x-4">
            <div className="p-3 bg-orange-100 text-orange-600 rounded-lg">
              <Inbox className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Incoming Items</p>
              <h3 className="text-2xl font-bold text-gray-900">{incomingItems.length}</h3>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 flex items-center space-x-4">
            <div className="p-3 bg-red-100 text-medical-danger rounded-lg">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-500">Expired Items</p>
              <h3 className="text-2xl font-bold text-gray-900">{stats.expired}</h3>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6">
        <Card className="overflow-hidden border-none shadow-lg">
          <CardHeader className="bg-white border-b border-gray-100 pb-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2 text-xl font-bold text-gray-900">
                  <ClipboardList className="h-6 w-6 text-medical-blue" />
                  Workflow Pipeline
                </CardTitle>
                <p className="text-sm text-gray-500 mt-1">Track and manage items through CSSD stages</p>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-widest bg-gray-50 px-3 py-1.5 rounded-full border border-gray-100">
                <Clock className="h-3 w-3" /> Real-time Updates
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {/* Modern Stage Navigator */}
            <div className="bg-gray-50/50 border-b border-gray-100 p-2 overflow-x-auto no-scrollbar">
              <div className="flex gap-2 min-w-max">
                {[
                  { id: 'incoming', label: 'Incoming', count: incomingItems.length, color: 'bg-orange-500' },
                  { id: 'dirty', label: 'Dirty', count: dirtyItems.length, color: 'bg-red-500' },
                  { id: 'washing', label: 'Washing', count: washingItems.length, color: 'bg-blue-400' },
                  { id: 'assembling', label: 'Assembling', count: assemblingItems.length, color: 'bg-orange-400' },
                  { id: 'packaging', label: 'Packaging', count: packagingItems.length, color: 'bg-purple-500' },
                  { id: 'sterilizing', label: 'Sterilizing', count: sterilizingItems.length, color: 'bg-blue-600' },
                  { id: 'ready', label: 'Ready', count: readyItems.length, color: 'bg-medical-success' },
                  { id: 'issued', label: 'Issued', count: issuedItems.length, color: 'bg-gray-700' },
                  { id: 'dispatched', label: 'Dispatched', count: dispatchedItems.length, color: 'bg-indigo-600' },
                  { id: 'acknowledged', label: 'Used', count: acknowledgedItems.length, color: 'bg-medical-blue' }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "relative px-5 py-3 rounded-xl transition-all duration-200 flex flex-col items-start gap-1 group",
                      activeTab === tab.id 
                        ? "bg-white shadow-md ring-1 ring-black/5" 
                        : "hover:bg-white/50"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <div className={cn("h-2 w-2 rounded-full", tab.color)} />
                      <span className={cn(
                        "text-xs font-bold uppercase tracking-wider transition-colors",
                        activeTab === tab.id ? "text-gray-900" : "text-gray-400 group-hover:text-gray-600"
                      )}>
                        {tab.label}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className={cn(
                        "text-xl font-black",
                        activeTab === tab.id ? "text-medical-blue" : "text-gray-300"
                      )}>
                        {tab.count}
                      </span>
                      <span className="text-[10px] font-bold text-gray-400 uppercase">Items</span>
                    </div>
                    {activeTab === tab.id && (
                      <div className={cn("absolute bottom-0 left-0 right-0 h-1 rounded-full mx-2", tab.color)} />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-6 max-h-[700px] overflow-y-auto no-scrollbar">
              <div className="grid grid-cols-1 gap-4">
                {/* Modern Item Cards */}
                {activeTab === 'incoming' && incomingItems.map(item => (
                  <div key={item.id} className="group bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-xl hover:border-medical-blue/20 transition-all duration-300 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-orange-50 rounded-2xl flex items-center justify-center text-orange-500 group-hover:scale-110 transition-transform">
                        <Inbox className="h-6 w-6" />
                      </div>
                      <div>
                        <h4 className="font-black text-gray-900 text-lg">{item.set_name}</h4>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs font-bold text-gray-400 uppercase flex items-center gap-1">
                            <Package className="h-3 w-3" /> {item.department}
                          </span>
                          <span className="h-1 w-1 bg-gray-300 rounded-full" />
                          <span className="text-xs font-bold text-gray-400 uppercase flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {item.timestamp ? format(new Date(item.timestamp), 'HH:mm') : 'N/A'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Button variant="outline" size="sm" onClick={() => openReceiveModal(item)} className="rounded-xl border-gray-200 font-bold hover:bg-gray-50">View Details</Button>
                      <Button size="sm" onClick={() => openReceiveModal(item)} className="bg-medical-blue rounded-xl px-6 font-bold shadow-lg shadow-blue-200">Receive Item</Button>
                    </div>
                  </div>
                ))}

                {activeTab === 'dirty' && dirtyItems.map(item => (
                  <div key={item.id} className="group bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-xl hover:border-red-500/20 transition-all duration-300 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-red-50 rounded-2xl flex items-center justify-center text-red-500 group-hover:scale-110 transition-transform">
                        <AlertTriangle className="h-6 w-6" />
                      </div>
                      <div>
                        <h4 className="font-black text-gray-900 text-lg">{item.set_name}</h4>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs font-bold text-gray-400 uppercase">{item.department}</span>
                          <span className="h-1 w-1 bg-gray-300 rounded-full" />
                          <span className="text-xs font-bold text-red-500 uppercase">Status: Dirty</span>
                        </div>
                      </div>
                    </div>
                    <Button size="sm" onClick={() => updateStatus(item, 'Washing')} className="bg-red-500 hover:bg-red-600 rounded-xl px-6 font-bold shadow-lg shadow-red-200">Start Washing</Button>
                  </div>
                ))}

                {activeTab === 'washing' && washingItems.map(item => (
                  <div key={item.id} className="group bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-xl hover:border-blue-400/20 transition-all duration-300 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-blue-50 rounded-2xl flex items-center justify-center text-blue-400 group-hover:scale-110 transition-transform">
                        <ArrowDownToLine className="h-6 w-6" />
                      </div>
                      <div>
                        <h4 className="font-black text-gray-900 text-lg">{item.set_name}</h4>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs font-bold text-gray-400 uppercase">{item.department}</span>
                          <span className="h-1 w-1 bg-gray-300 rounded-full" />
                          <span className="text-xs font-bold text-blue-500 uppercase">In Washing</span>
                        </div>
                      </div>
                    </div>
                    <Button size="sm" onClick={() => updateStatus(item, 'Assembling')} className="bg-blue-400 hover:bg-blue-500 rounded-xl px-6 font-bold shadow-lg shadow-blue-100">Forward to Assembling</Button>
                  </div>
                ))}

                {activeTab === 'assembling' && assemblingItems.map(item => (
                  <div key={item.id} className="group bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-xl hover:border-orange-400/20 transition-all duration-300 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-orange-50 rounded-2xl flex items-center justify-center text-orange-400 group-hover:scale-110 transition-transform">
                        <Layers className="h-6 w-6" />
                      </div>
                      <div>
                        <h4 className="font-black text-gray-900 text-lg">{item.set_name}</h4>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs font-bold text-gray-400 uppercase">{item.department}</span>
                          <span className="h-1 w-1 bg-gray-300 rounded-full" />
                          <span className="text-xs font-bold text-orange-500 uppercase">Assembling</span>
                        </div>
                      </div>
                    </div>
                    <Button size="sm" onClick={() => openPackingModal(item)} className="bg-orange-400 hover:bg-orange-500 rounded-xl px-6 font-bold shadow-lg shadow-orange-100">Send to Packaging</Button>
                  </div>
                ))}

                {activeTab === 'packaging' && packagingItems.map(item => (
                  <div key={item.id} className="group bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-xl hover:border-purple-500/20 transition-all duration-300 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-purple-50 rounded-2xl flex items-center justify-center text-purple-500 group-hover:scale-110 transition-transform">
                        <Package className="h-6 w-6" />
                      </div>
                      <div>
                        <h4 className="font-black text-gray-900 text-lg">{item.set_name}</h4>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs font-bold text-gray-400 uppercase">{item.department}</span>
                          <span className="h-1 w-1 bg-gray-300 rounded-full" />
                          <span className="text-xs font-bold text-purple-500 uppercase">Packaging</span>
                        </div>
                      </div>
                    </div>
                    <Button size="sm" onClick={() => openSterilizeModal(item)} className="bg-purple-500 hover:bg-purple-600 rounded-xl px-6 font-bold shadow-lg shadow-purple-100">Load for Sterilization</Button>
                  </div>
                ))}

                {activeTab === 'sterilizing' && sterilizingItems.map(item => (
                  <div key={item.id} className="group bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-xl hover:border-blue-600/20 transition-all duration-300 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-blue-50 rounded-2xl flex items-center justify-center text-blue-600 group-hover:scale-110 transition-transform">
                        <CheckCircle className="h-6 w-6" />
                      </div>
                      <div>
                        <h4 className="font-black text-gray-900 text-lg">{item.set_name}</h4>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs font-bold text-gray-400 uppercase">Machine: {item.machine_id}</span>
                          <span className="h-1 w-1 bg-gray-300 rounded-full" />
                          <span className="text-xs font-bold text-blue-600 uppercase tracking-widest animate-pulse">Sterilizing...</span>
                        </div>
                      </div>
                    </div>
                    <Button size="sm" onClick={() => updateStatus(item, 'Ready')} className="bg-blue-600 hover:bg-blue-700 rounded-xl px-6 font-bold shadow-lg shadow-blue-200">Mark as Ready</Button>
                  </div>
                ))}

                {activeTab === 'ready' && readyItems.map(item => (
                  <div key={item.id} className="group bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-xl hover:border-medical-success/20 transition-all duration-300 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-green-50 rounded-2xl flex items-center justify-center text-medical-success group-hover:scale-110 transition-transform">
                        <CheckCircle className="h-6 w-6" />
                      </div>
                      <div>
                        <h4 className="font-black text-gray-900 text-lg">{item.set_name}</h4>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs font-bold text-gray-400 uppercase">{item.department}</span>
                          <span className="h-1 w-1 bg-gray-300 rounded-full" />
                          <span className="text-xs font-bold text-medical-success uppercase">Ready for Dispatch</span>
                        </div>
                      </div>
                    </div>
                    <Button size="sm" onClick={() => updateStatus(item, 'Issued')} className="bg-medical-success hover:bg-green-700 rounded-xl px-6 font-bold shadow-lg shadow-green-100">Issue to Dept</Button>
                  </div>
                ))}

                {activeTab === 'issued' && issuedItems.map(item => (
                  <div key={item.id} className="group bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-xl hover:border-gray-700/20 transition-all duration-300 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-gray-100 rounded-2xl flex items-center justify-center text-gray-700 group-hover:scale-110 transition-transform">
                        <Truck className="h-6 w-6" />
                      </div>
                      <div>
                        <h4 className="font-black text-gray-900 text-lg">{item.set_name}</h4>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs font-bold text-gray-400 uppercase">{item.department}</span>
                          <span className="h-1 w-1 bg-gray-300 rounded-full" />
                          <span className="text-xs font-bold text-gray-600 uppercase">Issued</span>
                        </div>
                      </div>
                    </div>
                    <Button size="sm" onClick={() => updateStatus(item, 'Dispatched')} className="bg-gray-700 hover:bg-gray-800 rounded-xl px-6 font-bold shadow-lg shadow-gray-200">Mark as Dispatched</Button>
                  </div>
                ))}

                {activeTab === 'dispatched' && dispatchedItems.map(item => (
                  <div key={item.id} className="group bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-xl hover:border-indigo-600/20 transition-all duration-300 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 group-hover:scale-110 transition-transform">
                        <Truck className="h-6 w-6" />
                      </div>
                      <div>
                        <h4 className="font-black text-gray-900 text-lg">{item.set_name}</h4>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-xs font-bold text-gray-400 uppercase">{item.department}</span>
                          <span className="h-1 w-1 bg-gray-300 rounded-full" />
                          <span className="text-xs font-bold text-indigo-600 uppercase">Dispatched</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-bold text-indigo-600 bg-indigo-50 px-4 py-2 rounded-xl border border-indigo-100">
                      <Clock className="h-3 w-3 animate-spin-slow" /> Waiting for Dept Acceptance
                    </div>
                  </div>
                ))}

                {activeTab === 'acknowledged' && acknowledgedItems.map(item => (
                  <div key={item.id} className="group bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-xl hover:border-medical-blue/20 transition-all duration-300 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-blue-50 rounded-2xl flex items-center justify-center text-medical-blue group-hover:scale-110 transition-transform">
                        <CheckCircle className="h-6 w-6" />
                      </div>
                      <div className="flex-1">
                        <h4 className="font-black text-gray-900 text-lg">{item.set_name}</h4>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-1">
                          <span className="text-[10px] font-black text-gray-400 uppercase">Used for: <span className="text-gray-900">{item.usage_patient}</span></span>
                          <span className="text-[10px] font-black text-gray-400 uppercase">Doctor: <span className="text-gray-900">Dr. {item.usage_doctor}</span></span>
                          <span className="text-[10px] font-black text-gray-400 uppercase">Dept: <span className="text-gray-900">{item.department}</span></span>
                          <span className="text-[10px] font-black text-gray-400 uppercase">Date: <span className="text-gray-900">{item.used_timestamp ? format(new Date(item.used_timestamp), 'MMM dd') : 'N/A'}</span></span>
                        </div>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => { setSelectedItem(item); setIsViewModalOpen(true); }} className="rounded-xl border-gray-200 font-bold hover:bg-gray-50">View Lifecycle</Button>
                  </div>
                ))}

                {((activeTab === 'incoming' && incomingItems.length === 0) ||
                  (activeTab === 'dirty' && dirtyItems.length === 0) ||
                  (activeTab === 'washing' && washingItems.length === 0) ||
                  (activeTab === 'assembling' && assemblingItems.length === 0) ||
                  (activeTab === 'packaging' && packagingItems.length === 0) ||
                  (activeTab === 'sterilizing' && sterilizingItems.length === 0) ||
                  (activeTab === 'ready' && readyItems.length === 0) ||
                  (activeTab === 'issued' && issuedItems.length === 0) ||
                  (activeTab === 'dispatched' && dispatchedItems.length === 0) ||
                  (activeTab === 'acknowledged' && acknowledgedItems.length === 0)) && (
                  <div className="py-20 flex flex-col items-center justify-center text-center">
                    <div className="h-20 w-20 bg-gray-50 rounded-full flex items-center justify-center text-gray-200 mb-4">
                      <ClipboardList className="h-10 w-10" />
                    </div>
                    <h3 className="text-lg font-bold text-gray-900">No items in this stage</h3>
                    <p className="text-sm text-gray-500 max-w-xs mt-1">Items will appear here as they move through the CSSD workflow.</p>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Modal isOpen={isReceiveModalOpen} onClose={() => setIsReceiveModalOpen(false)} title="Receiving Details" className="max-w-4xl">
        {selectedItem && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 bg-gray-50 p-4 rounded-lg border border-gray-100">
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Set / Item Name</p>
                <p className="font-bold text-medical-blue">{selectedItem.set_name}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Quantity</p>
                <p className="font-medium">{selectedItem.set_quantity || 1} {selectedItem.is_set ? 'Sets' : 'Items'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Department</p>
                <p className="font-medium">{selectedItem.department}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Sent By</p>
                <p className="font-medium">{selectedItem.sent_by_name}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Date & Time</p>
                <p className="font-medium">{selectedItem.timestamp ? format(new Date(selectedItem.timestamp), 'PPp') : 'N/A'}</p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-gray-900 flex items-center gap-2">
                  <ClipboardList className="h-5 w-5 text-medical-blue" />
                  Item Verification Checklist
                </h3>
                <div className="flex gap-2">
                  <Button 
                    size="sm" 
                    variant="outline" 
                    onClick={() => {
                      const allOk: Record<number, string> = {};
                      selectedItem.items?.forEach((_: any, idx: number) => allOk[idx] = 'OK');
                      setItemStatuses(allOk);
                    }}
                    className="text-xs h-8 border-medical-success text-medical-success hover:bg-green-50"
                  >
                    Select All OK
                  </Button>
                  <Button 
                    size="sm" 
                    variant="outline" 
                    onClick={() => {
                      const reset: Record<number, string> = {};
                      selectedItem.items?.forEach((_: any, idx: number) => reset[idx] = 'Pending');
                      setItemStatuses(reset);
                    }}
                    className="text-xs h-8"
                  >
                    Reset
                  </Button>
                </div>
              </div>
              <div className="border rounded-lg overflow-hidden shadow-sm max-h-[400px] overflow-y-auto no-scrollbar">
                <table className="medical-table">
                  <thead>
                    <tr>
                      <th className="w-12">S.No</th>
                      <th>Item Name</th>
                      <th>Cat No</th>
                      <th className="text-center">Expected Qty</th>
                      <th className="text-center">Verification</th>
                      <th>Remark</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedItem.items?.map((item: any, idx: number) => (
                      <TableRow key={idx}>
                        <TableCell className="text-center text-xs text-gray-400 font-mono">{idx + 1}</TableCell>
                        <TableCell className="font-medium">{item.item_name}</TableCell>
                        <TableCell className="text-xs font-mono">{item.cat_no}</TableCell>
                        <TableCell className="text-center font-bold">{item.expected_quantity}</TableCell>
                        <TableCell>
                          <div className="flex items-center justify-center gap-2">
                            <Button 
                              size="sm" 
                              variant={itemStatuses[idx] === 'OK' ? 'default' : 'outline'}
                              className={cn(
                                "h-8 w-8 p-0 rounded-full transition-all",
                                itemStatuses[idx] === 'OK' ? "bg-medical-success hover:bg-green-700" : "text-medical-success border-medical-success hover:bg-green-50"
                              )}
                              onClick={() => setItemStatuses({...itemStatuses, [idx]: 'OK'})}
                              title="Mark as OK"
                            >
                              <Check className="h-4 w-4" />
                            </Button>
                            
                            <Button 
                              size="sm" 
                              variant={itemStatuses[idx] === 'Missing' ? 'default' : 'outline'}
                              className={cn(
                                "h-8 w-8 p-0 rounded-full transition-all",
                                itemStatuses[idx] === 'Missing' ? "bg-medical-danger hover:bg-red-700" : "text-medical-danger border-medical-danger hover:bg-red-50"
                              )}
                              onClick={() => setItemStatuses({...itemStatuses, [idx]: 'Missing'})}
                              title="Mark as Missing"
                            >
                              <X className="h-4 w-4" />
                            </Button>

                            <Button 
                              size="sm" 
                              variant={itemStatuses[idx] === 'Damaged' ? 'default' : 'outline'}
                              className={cn(
                                "h-8 w-8 p-0 rounded-full transition-all",
                                itemStatuses[idx] === 'Damaged' ? "bg-medical-warning hover:bg-yellow-600" : "text-medical-warning border-medical-warning hover:bg-yellow-50"
                              )}
                              onClick={() => setItemStatuses({...itemStatuses, [idx]: 'Damaged'})}
                              title="Mark as Damaged"
                            >
                              <AlertTriangle className="h-4 w-4" />
                            </Button>

                            {itemStatuses[idx] !== 'Pending' && (
                              <span className={cn(
                                "text-[10px] font-bold uppercase px-1.5 py-0.5 rounded",
                                itemStatuses[idx] === 'OK' ? "text-medical-success bg-green-50" :
                                itemStatuses[idx] === 'Missing' ? "text-medical-danger bg-red-50" :
                                "text-medical-warning bg-yellow-50"
                              )}>
                                {itemStatuses[idx]}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Input 
                            placeholder="Add remark..." 
                            value={itemRemarks[idx] || ''}
                            onChange={(e) => setItemRemarks({...itemRemarks, [idx]: e.target.value})}
                            className="h-8 text-sm"
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-between items-center pt-4 border-t">
              <Button variant="outline" onClick={() => setIsRejectModalOpen(true)} className="text-medical-danger border-medical-danger hover:bg-red-50">
                <X className="h-4 w-4 mr-2" /> Reject and Return
              </Button>
              <div className="flex gap-3">
                <Button variant="outline" onClick={() => setIsReceiveModalOpen(false)}>Cancel</Button>
                <Button 
                  onClick={handleReceive} 
                  className="bg-medical-blue hover:bg-blue-700 px-8"
                  disabled={!selectedItem.items?.every((_: any, idx: number) => itemStatuses[idx] !== 'Pending')}
                >
                  Accept and Mark as Dirty
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={isRejectModalOpen} onClose={() => setIsRejectModalOpen(false)} title="Reason for Rejection">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Return Condition</label>
            <Select value={rejectionCondition} onChange={(e) => setRejectionCondition(e.target.value)}>
              <option value="Missing">Missing</option>
              <option value="Damaged">Damaged</option>
              <option value="Other">Other</option>
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Remark / Reason</label>
            <Input 
              value={rejectionRemark} 
              onChange={(e) => setRejectionRemark(e.target.value)} 
              placeholder="Enter rejection details..." 
            />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button variant="outline" onClick={() => setIsRejectModalOpen(false)}>Cancel</Button>
            <Button 
              onClick={handleReject} 
              className="bg-medical-danger hover:bg-red-700"
              disabled={!rejectionRemark.trim()}
            >
              Confirm Rejection
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={isPackingModalOpen} onClose={() => setIsPackingModalOpen(false)} title="Packaging Checklist" className="max-w-4xl">
        {selectedItem && (
          <div className="space-y-6">
            <div className="bg-purple-50 p-4 rounded-lg border border-purple-100">
              <h4 className="font-bold text-purple-900">{selectedItem.set_name}</h4>
              <p className="text-sm text-purple-700">Please verify every item before sealing the package.</p>
            </div>

            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <ClipboardList className="h-5 w-5 text-medical-blue" />
                Packaging Checklist
              </h3>
              <div className="flex gap-2">
                <Button 
                  size="sm" 
                  variant="outline" 
                  onClick={() => {
                    const allChecked: Record<number, boolean> = {};
                    selectedItem.items?.forEach((_: any, idx: number) => allChecked[idx] = true);
                    setPackingChecklist(allChecked);
                  }}
                  className="text-xs h-8 border-medical-blue text-medical-blue hover:bg-blue-50"
                >
                  Select All
                </Button>
                <Button 
                  size="sm" 
                  variant="outline" 
                  onClick={() => {
                    const noneChecked: Record<number, boolean> = {};
                    selectedItem.items?.forEach((_: any, idx: number) => noneChecked[idx] = false);
                    setPackingChecklist(noneChecked);
                  }}
                  className="text-xs h-8"
                >
                  Unselect All
                </Button>
              </div>
            </div>
            <div className="border rounded-lg overflow-hidden shadow-sm max-h-[400px] overflow-y-auto no-scrollbar">
              <table className="medical-table">
                <thead>
                  <tr>
                    <th className="w-12">S.No</th>
                    <th>Item Name</th>
                    <th>Cat No</th>
                    <th className="text-center">Pack Status</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedItem.items?.map((item: any, idx: number) => (
                    <tr key={idx} className={cn(packingChecklist[idx] ? "bg-green-50" : "")}>
                      <td className="text-center text-gray-400">{idx + 1}</td>
                      <td className="font-medium">{item.item_name}</td>
                      <td className="text-xs font-mono">{item.cat_no}</td>
                      <td className="text-center">
                        <button
                          onClick={() => setPackingChecklist({...packingChecklist, [idx]: !packingChecklist[idx]})}
                          className={cn(
                            "p-2 rounded-full transition-all",
                            packingChecklist[idx] 
                              ? "bg-medical-success text-white" 
                              : "bg-gray-100 text-gray-400 hover:bg-gray-200"
                          )}
                        >
                          <Check className="h-5 w-5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t">
              <Button variant="outline" onClick={() => setIsPackingModalOpen(false)}>Cancel</Button>
              <Button 
                onClick={handlePackingComplete} 
                className="bg-purple-600 hover:bg-purple-700 px-8"
                disabled={!selectedItem.items?.every((_: any, idx: number) => packingChecklist[idx])}
              >
                Complete Packing
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={isSterilizeModalOpen} onClose={() => setIsSterilizeModalOpen(false)} title="Sterilization Loading">
        {selectedItem && (
          <div className="space-y-6">
            <div className="bg-blue-50 p-4 rounded-lg border border-blue-100">
              <h4 className="font-bold text-blue-900">{selectedItem.set_name}</h4>
              <p className="text-sm text-blue-700">Assign a machine for this sterilization cycle.</p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">Machine ID / No.</label>
              <Input 
                placeholder="Enter Machine ID (e.g., AUTOCLAVE-01)" 
                value={machineId}
                onChange={(e) => setMachineId(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t">
              <Button variant="outline" onClick={() => setIsSterilizeModalOpen(false)}>Cancel</Button>
              <Button 
                onClick={handleSterilizeStart} 
                className="bg-blue-600 hover:bg-blue-700 px-8"
                disabled={!machineId}
              >
                Start Sterilization
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={isViewModalOpen} onClose={() => setIsViewModalOpen(false)} title="Received Details" className="max-w-4xl">
        {selectedItem && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 bg-gray-50 p-4 rounded-lg border border-gray-100">
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Set / Item Name</p>
                <p className="font-bold text-medical-blue">{selectedItem.set_name}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Tracking ID</p>
                <p className="font-bold text-medical-blue">{selectedItem.tracking_id || 'N/A'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Type</p>
                <p className="font-medium">{selectedItem.is_set ? 'Instrument Set' : 'Individual Item'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Department</p>
                <p className="font-medium">{selectedItem.department}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Sent By</p>
                <p className="font-medium">{selectedItem.sent_by_name}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Received By</p>
                <p className="font-medium">{selectedItem.received_by_name}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Received Date & Time</p>
                <p className="font-medium">{selectedItem.received_timestamp ? format(new Date(selectedItem.received_timestamp), 'PPp') : 'N/A'}</p>
              </div>
              {selectedItem.status === 'Used' && (
                <>
                  <div className="col-span-full border-t pt-4 mt-2">
                    <p className="text-sm font-bold text-medical-blue flex items-center gap-2 mb-3">
                      <ClipboardList className="h-4 w-4" /> Clinical Usage Details
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Doctor Name</p>
                    <p className="font-bold text-gray-900">Dr. {selectedItem.usage_doctor}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Patient Name / ID</p>
                    <p className="font-bold text-gray-900">{selectedItem.usage_patient}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">Usage Date</p>
                    <p className="font-medium">{selectedItem.used_timestamp ? format(new Date(selectedItem.used_timestamp), 'PPp') : 'N/A'}</p>
                  </div>
                </>
              )}
            </div>

            <div>
              <h3 className="font-bold text-gray-900 mb-3">Verified Item Status</h3>
              <div className="border rounded-lg overflow-hidden shadow-sm">
                <table className="medical-table">
                  <thead>
                    <tr>
                      <th className="w-12">S.No</th>
                      <th>Item Name</th>
                      <th>Cat No</th>
                      <th className="text-center">Expected Qty</th>
                      <th className="text-center">Status</th>
                      <th>Remark</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedItem.items?.map((item: any, idx: number) => (
                      <TableRow key={idx}>
                        <TableCell className="text-center text-xs text-gray-400 font-mono">{idx + 1}</TableCell>
                        <TableCell className="font-medium">{item.item_name}</TableCell>
                        <TableCell className="text-xs font-mono">{item.cat_no}</TableCell>
                        <TableCell className="text-center font-bold">{item.expected_quantity}</TableCell>
                        <TableCell className="text-center">
                          <span className={cn(
                            "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold",
                            item.status === 'OK' ? "text-medical-success bg-green-50" :
                            item.status === 'Missing' ? "text-medical-danger bg-red-50" :
                            "text-medical-warning bg-yellow-50"
                          )}>
                            {item.status === 'OK' ? <Check className="w-3 h-3" /> : 
                             item.status === 'Missing' ? <X className="w-3 h-3" /> : 
                             <AlertTriangle className="w-3 h-3" />}
                            {item.status}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm text-gray-600">
                          {item.remark || '-'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t">
              <Button onClick={() => setIsViewModalOpen(false)} className="bg-medical-blue">Close</Button>
            </div>
          </div>
        )}
      </Modal>
      <Modal 
        isOpen={isQRSuccessModalOpen} 
        onClose={() => {
          setIsQRSuccessModalOpen(false);
          setSelectedItem(null);
        }} 
        title="QR Code Generated"
      >
        <div className="text-center space-y-6 py-4">
          <div className="flex justify-center">
            <div className="bg-green-100 p-4 rounded-full">
              <QrCode className="h-12 w-12 text-medical-success" />
            </div>
          </div>
          <div>
            <h3 className="text-xl font-bold text-gray-900">Successfully Received!</h3>
            <p className="text-gray-500 mt-2">The QR code for <span className="font-bold text-medical-blue">{selectedItem?.set_name}</span> has been downloaded.</p>
          </div>
          
          <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 text-left">
            <p className="text-sm font-bold text-medical-blue flex items-center gap-2 mb-2">
              <AlertTriangle className="h-4 w-4" /> Important Note:
            </p>
            <p className="text-sm text-blue-700">
              Please print this QR code and <span className="font-bold underline">paste it onto the tray or item container</span>. This will be used for tracking the set through the entire sterilization process.
            </p>
          </div>

          <Button 
            onClick={() => {
              setIsQRSuccessModalOpen(false);
              setSelectedItem(null);
            }}
            className="w-full bg-medical-blue"
          >
            Got it, Proceed
          </Button>
        </div>
      </Modal>
    </div>
  );
}

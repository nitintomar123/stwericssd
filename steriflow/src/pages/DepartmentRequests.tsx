import React, { useEffect, useState } from 'react';
import { collection, query, onSnapshot, addDoc, updateDoc, doc, setDoc, orderBy, where } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuthStore, DEPARTMENTS } from '../store/useAuthStore';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/Table';
import { Plus, AlertCircle, ChevronRight, ChevronLeft, ShoppingCart, Trash2, Minus, Check } from 'lucide-react';
import { cn } from '../lib/utils';
import { format } from 'date-fns';
import { getNextTrackingId } from '../lib/counter-utils';

const CATEGORIES = [
  'Single Instrument',
  'Instrument Set',
  'Linen',
  'Dressing Material',
  'Implant'
];

export default function DepartmentRequests() {
  const { profile } = useAuthStore();
  const [requests, setRequests] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [sets, setSets] = useState<any[]>([]);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isReminderModalOpen, setIsReminderModalOpen] = useState(false);
  const [pendingAcks, setPendingAcks] = useState<any[]>([]);
  
  // Multi-step form state
  const [step, setStep] = useState(1);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedSet, setSelectedSet] = useState<any>(null);
  const [setQuantity, setSetQuantity] = useState(1);
  const [availableItems, setAvailableItems] = useState<any[]>([]);
  const [cart, setCart] = useState<any[]>([]);

  useEffect(() => {
    // Fetch requests (transactions)
    const q = query(collection(db, 'transactions'), orderBy('timestamp', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setRequests(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'transactions'));

    // Fetch items
    const itemsQ = query(collection(db, 'items'), where('is_active', '==', true));
    const unsubscribeItems = onSnapshot(itemsQ, (snapshot) => {
      setItems(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    // Fetch sets
    const setsQ = query(collection(db, 'sets'), where('is_active', '==', true));
    const unsubscribeSets = onSnapshot(setsQ, (snapshot) => {
      setSets(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    return () => {
      unsubscribe();
      unsubscribeItems();
      unsubscribeSets();
    };
  }, []);

  const resetForm = () => {
    setStep(1);
    setSelectedCategory('');
    setSelectedSet(null);
    setSetQuantity(1);
    setAvailableItems([]);
    setCart([]);
  };

  const handleCategorySelect = (cat: string) => {
    setSelectedCategory(cat);
    if (cat === 'Instrument Set') {
      setStep(2);
    } else {
      // For other categories, show individual items of that category
      const filtered = items.filter(i => i.category === cat);
      setAvailableItems(filtered);
      setStep(3);
    }
  };

  const handleSetSelect = (set: any) => {
    setSelectedSet(set);
    setAvailableItems(set.items || []);
    // Auto-select all items in the set with their fixed quantities from inventory
    setCart(set.items?.map((i: any) => ({ ...i, quantity: i.quantity || 1 })) || []);
    setStep(3);
  };

  const toggleItemInCart = (item: any) => {
    const itemName = item.item_name || item.name;
    const exists = cart.find(i => {
      const iName = i.item_name || i.name;
      if (item.id && i.id) return i.id === item.id;
      return iName === itemName;
    });
    
    if (exists) {
      setCart(cart.filter(i => {
        const iName = i.item_name || i.name;
        if (item.id && i.id) return i.id !== item.id;
        return iName !== itemName;
      }));
    } else {
      setCart([...cart, { ...item, quantity: 1 }]);
    }
  };

  const updateQuantity = (itemName: string, delta: number) => {
    setCart(cart.map(i => {
      const iName = i.item_name || i.name;
      if (iName === itemName) {
        return { ...i, quantity: Math.max(1, i.quantity + delta) };
      }
      return i;
    }));
  };

  const handleSubmit = async () => {
    if (cart.length === 0) return;
    
    try {
      const trackingId = await getNextTrackingId();
      const docRef = doc(collection(db, 'transactions'));
      const transactionData = {
        id: docRef.id,
        tracking_id: trackingId,
        category: selectedCategory,
        set_name: selectedSet ? selectedSet.set_name : 'Individual Items',
        is_set: selectedCategory === 'Instrument Set',
        set_quantity: selectedCategory === 'Instrument Set' ? setQuantity : 1,
        items: cart.map(i => ({
          item_name: i.item_name || i.name,
          cat_no: i.cat_no || 'N/A',
          expected_quantity: selectedCategory === 'Instrument Set' ? i.quantity * setQuantity : i.quantity,
          status: 'Pending',
          remark: ''
        })),
        department: profile?.role,
        requested_by: profile?.uid,
        requested_by_name: profile?.name,
        status: 'Pending',
        timestamp: new Date().toISOString()
      };

      await setDoc(docRef, transactionData);
      
      await addDoc(collection(db, 'logs'), {
        action: 'Sent to CSSD',
        details: `Sent ${transactionData.set_name} from ${transactionData.department}`,
        tracking_id: trackingId,
        user_uid: profile?.uid,
        user_name: profile?.name,
        employee_id: profile?.employee_id,
        timestamp: new Date().toISOString()
      });

      setIsAddModalOpen(false);
      resetForm();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'transactions');
    }
  };

  const isCSSD = ['Admin', 'Manager', 'Incharge'].includes(profile?.role || '');
  const isDepartment = DEPARTMENTS.includes(profile?.role as any);

  const filteredRequests = isDepartment 
    ? requests.filter(r => r.department === profile?.role)
    : requests;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-medical-blue">Department Requests</h1>
          <p className="text-gray-500">Manage instrument requests between Departments and CSSD</p>
        </div>
        {isDepartment && (
          <Button 
            onClick={() => { 
              const unacknowledged = requests.filter(r => r.status === 'Accepted');
              if (unacknowledged.length > 0) {
                setPendingAcks(unacknowledged);
                setIsReminderModalOpen(true);
              } else {
                resetForm(); 
                setIsAddModalOpen(true); 
              }
            }} 
            className="gap-2 bg-medical-blue hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" /> Send to CSSD
          </Button>
        )}
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <table className="medical-table">
          <thead>
            <tr>
              <th>Set / Category</th>
              <th>Items Count</th>
              <th>Requested By</th>
              <th>Status</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            {filteredRequests.map((req) => (
              <TableRow key={req.id}>
                <TableCell>
                  <div className="font-medium text-medical-blue">{req.set_name}</div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">ID: {req.tracking_id || 'N/A'}</span>
                    <span className="h-1 w-1 bg-gray-300 rounded-full" />
                    <span className="text-xs text-gray-400">{req.category}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <span className="font-medium">{req.items?.length || 0}</span> items
                </TableCell>
                <TableCell>
                  <div>{req.requested_by_name}</div>
                  <div className="text-xs text-gray-400">{req.department}</div>
                </TableCell>
                <TableCell>
                  <span className={cn(
                    "px-2.5 py-1 rounded-full text-xs font-medium",
                    req.status === 'Pending' ? 'bg-medical-warning/20 text-medical-warning' :
                    req.status === 'Received' ? 'bg-medical-success/20 text-medical-success' :
                    'bg-gray-100 text-gray-800'
                  )}>
                    {req.status}
                  </span>
                </TableCell>
                <TableCell className="text-gray-500">
                  {req.timestamp ? new Date(req.timestamp).toLocaleString() : 'N/A'}
                </TableCell>
              </TableRow>
            ))}
            {filteredRequests.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-12 text-gray-500">
                  No transactions found.
                </TableCell>
              </TableRow>
            )}
          </tbody>
        </table>
      </div>

      <Modal 
        isOpen={isAddModalOpen} 
        onClose={() => setIsAddModalOpen(false)} 
        title="Send to CSSD Workflow"
        className="max-w-4xl"
      >
        <div className="space-y-6">
          {/* Progress Bar */}
          <div className="flex items-center justify-between px-8">
            {[1, 2, 3, 4].map((s) => (
              <div key={s} className="flex items-center">
                <div className={cn(
                  "h-8 w-8 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-colors",
                  step >= s ? "bg-medical-blue border-medical-blue text-white" : "border-gray-200 text-gray-400"
                )}>
                  {s}
                </div>
                {s < 4 && (
                  <div className={cn(
                    "w-16 h-1 mx-2 rounded",
                    step > s ? "bg-medical-blue" : "bg-gray-200"
                  )} />
                )}
              </div>
            ))}
          </div>

          <div className="min-h-[400px]">
            {/* Step 1: Category Select */}
            {step === 1 && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4">
                <h3 className="text-lg font-bold text-center text-gray-900">1. Select Category</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {CATEGORIES.map(cat => (
                    <button
                      key={cat}
                      onClick={() => handleCategorySelect(cat)}
                      className="p-6 border-2 border-gray-100 rounded-xl hover:border-medical-blue hover:bg-blue-50 transition-all text-left group"
                    >
                      <p className="font-bold text-gray-900 group-hover:text-medical-blue">{cat}</p>
                      <p className="text-xs text-gray-500 mt-1">Send {cat.toLowerCase()} to CSSD for sterilization</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Step 2: Set Selection */}
            {step === 2 && (
              <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                    <ChevronLeft className="h-4 w-4" /> Back
                  </Button>
                  <h3 className="text-lg font-bold text-gray-900">2. Select Instrument Set</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[400px] overflow-y-auto no-scrollbar p-1">
                  {sets.map(set => (
                    <button
                      key={set.id}
                      onClick={() => handleSetSelect(set)}
                      className="p-4 border border-gray-200 rounded-lg hover:border-medical-blue hover:bg-blue-50 transition-all text-left"
                    >
                      <p className="font-bold text-gray-900">{set.set_name}</p>
                      <p className="text-xs text-gray-500">{set.items?.length || 0} items in this set</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Step 3: Item Checklist */}
            {step === 3 && (
              <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setStep(selectedCategory === 'Instrument Set' ? 2 : 1)}>
                      <ChevronLeft className="h-4 w-4" /> Back
                    </Button>
                    <h3 className="text-lg font-bold text-gray-900">3. Item Checklist</h3>
                  </div>
                  <div className="text-sm font-medium text-medical-blue">
                    {cart.length} items selected
                  </div>
                </div>
                
                <div className="border rounded-lg overflow-hidden max-h-[400px] overflow-y-auto no-scrollbar">
                  <table className="medical-table">
                    <thead>
                      <tr>
                        <th className="w-12">S.No</th>
                        <th className="w-12">Select</th>
                        <th>Item Name</th>
                        <th>Cat No</th>
                        <th>Size</th>
                        <th className="w-20 text-center">Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {availableItems.map((item, idx) => {
                        const itemName = item.item_name || item.name;
                        const isSelected = cart.some(i => {
                          const iName = i.item_name || i.name;
                          if (item.id && i.id) return i.id === item.id;
                          return iName === itemName;
                        });
                        return (
                          <tr key={idx} className={cn(isSelected && "bg-blue-50/50")}>
                            <td className="text-center text-xs text-gray-400 font-mono">{idx + 1}</td>
                            <td className="text-center">
                              <input 
                                type="checkbox" 
                                checked={isSelected}
                                onChange={() => toggleItemInCart(item)}
                                className="h-4 w-4 rounded border-gray-300 text-medical-blue focus:ring-medical-blue"
                              />
                            </td>
                            <td className="font-medium">{item.item_name || item.name}</td>
                            <td>{item.cat_no || 'N/A'}</td>
                            <td>{item.size || 'N/A'}</td>
                            <td className="text-center font-bold text-medical-blue">
                              {item.quantity || 1}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end pt-4">
                  <Button 
                    onClick={() => setStep(4)} 
                    disabled={cart.length === 0}
                    className="gap-2 bg-medical-blue"
                  >
                    Next: Quantity Control <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}

            {/* Step 4: Selected Items & Quantity Control */}
            {step === 4 && (
              <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setStep(3)}>
                      <ChevronLeft className="h-4 w-4" /> Back
                    </Button>
                    <h3 className="text-lg font-bold text-gray-900">4. Selected Items & Quantity</h3>
                  </div>
                </div>

                <div className="bg-blue-50 p-4 rounded-lg border border-blue-100 mb-4">
                  <p className="text-sm text-blue-800 font-medium flex items-center gap-2">
                    <ShoppingCart className="h-4 w-4" /> Review your selection before submission
                  </p>
                </div>

                {selectedCategory === 'Instrument Set' && (
                  <div className="flex items-center justify-between bg-white p-4 rounded-lg border shadow-sm mb-4">
                    <div>
                      <h4 className="font-bold text-gray-900">Set Quantity</h4>
                      <p className="text-sm text-gray-500">How many of this set are you sending?</p>
                    </div>
                    <div className="flex items-center gap-4 bg-gray-50 p-2 rounded-lg border">
                      <button 
                        onClick={() => setSetQuantity(Math.max(1, setQuantity - 1))}
                        className="p-2 rounded-md hover:bg-white hover:shadow-sm text-gray-600 transition-all"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="w-8 text-center font-bold text-lg">{setQuantity}</span>
                      <button 
                        onClick={() => setSetQuantity(setQuantity + 1)}
                        className="p-2 rounded-md hover:bg-white hover:shadow-sm text-gray-600 transition-all"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="border rounded-lg overflow-hidden max-h-[400px] overflow-y-auto no-scrollbar">
                  <table className="medical-table">
                    <thead>
                      <tr>
                        <th className="w-12">S.No</th>
                        <th>Item Name</th>
                        <th className="text-center">Quantity {selectedCategory === 'Instrument Set' && '(Per Set)'}</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map((item, idx) => (
                        <tr key={idx}>
                          <td className="text-center text-xs text-gray-400 font-mono">{idx + 1}</td>
                          <td className="font-medium">{item.item_name || item.name}</td>
                          <td className="text-center">
                            <div className="flex items-center justify-center gap-3">
                              <button 
                                onClick={() => updateQuantity(item.item_name || item.name, -1)}
                                className="p-1 rounded-full hover:bg-gray-100 text-gray-500"
                              >
                                <Minus className="h-4 w-4" />
                              </button>
                              <span className="w-8 text-center font-bold">{item.quantity}</span>
                              <button 
                                onClick={() => updateQuantity(item.item_name || item.name, 1)}
                                className="p-1 rounded-full hover:bg-gray-100 text-gray-500"
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                          <td className="text-right">
                            <button 
                              onClick={() => toggleItemInCart(item)}
                              className="text-medical-danger hover:text-red-700 p-1"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end gap-3 pt-6 border-t">
                  <Button variant="outline" onClick={() => setIsAddModalOpen(false)}>Cancel</Button>
                  <Button 
                    onClick={handleSubmit} 
                    className="gap-2 bg-medical-success hover:bg-green-700 text-white px-8"
                  >
                    <Check className="h-4 w-4" /> Submit to CSSD
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </Modal>

      <Modal isOpen={isReminderModalOpen} onClose={() => setIsReminderModalOpen(false)} title="Pending Acknowledgements Reminder">
        <div className="space-y-6">
          <div className="bg-orange-50 border border-orange-200 p-4 rounded-lg flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-orange-600 mt-0.5" />
            <div>
              <p className="font-bold text-orange-900">Acknowledgement Pending</p>
              <p className="text-sm text-orange-700">The following items have been received by your department but their clinical usage has not been acknowledged yet.</p>
            </div>
          </div>

          <div className="max-h-[300px] overflow-y-auto border rounded-lg">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product Name</TableHead>
                  <TableHead>Accepted By</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pendingAcks.map((ack, idx) => (
                  <TableRow key={idx}>
                    <TableCell className="font-medium">{ack.set_name}</TableCell>
                    <TableCell>{ack.accepted_by_name}</TableCell>
                    <TableCell className="text-xs text-gray-500">
                      {ack.accepted_timestamp ? format(new Date(ack.accepted_timestamp), 'MMM dd, HH:mm') : 'N/A'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-col gap-2 pt-4 border-t">
            <Button className="bg-medical-blue w-full" onClick={() => {
              setIsReminderModalOpen(false);
              resetForm();
              setIsAddModalOpen(true);
            }}>Proceed with New Request</Button>
            <Button variant="ghost" className="text-gray-500 w-full" onClick={() => setIsReminderModalOpen(false)}>Remind Me Later</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

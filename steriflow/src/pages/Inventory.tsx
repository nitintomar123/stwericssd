import React, { useEffect, useState } from 'react';
import { collection, query, onSnapshot, where, doc, updateDoc, addDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuthStore } from '../store/useAuthStore';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/Table';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { format } from 'date-fns';
import { 
  Plus, 
  Search, 
  Trash2, 
  Package, 
  Layers, 
  ClipboardList, 
  ChevronRight, 
  X, 
  Edit,
  Calendar,
  Tag,
  Box,
  Upload,
  Image as ImageIcon,
  Loader2,
  FileText
} from 'lucide-react';
import { cn } from '../lib/utils';
import { extractInventoryItems, extractInventorySets, extractSetItems } from '../services/geminiService';

type TabType = 'single' | 'sets' | 'linen' | 'dressing' | 'implant';

export default function Inventory() {
  const { profile } = useAuthStore();
  const [activeTab, setActiveTab] = useState<TabType>('single');
  const [items, setItems] = useState<any[]>([]);
  const [sets, setSets] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modals
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [isSetModalOpen, setIsSetModalOpen] = useState(false);
  const [isItemUploadModalOpen, setIsItemUploadModalOpen] = useState(false);
  const [isSetUploadModalOpen, setIsSetUploadModalOpen] = useState(false);
  const [isAIProcessing, setIsAIProcessing] = useState(false);
  const [bulkSetType, setBulkSetType] = useState('');
  const [editingItem, setEditingItem] = useState<any>(null);
  const [editingSet, setEditingSet] = useState<any>(null);

  // Form States - Single Item
  const [itemForm, setItemForm] = useState({
    name: '',
    category: 'Single Instrument',
    cat_no: '',
    size: '',
    expiry_date: '',
    quantity: 1
  });

  // Form States - Instrument Set
  const [setForm, setSetForm] = useState({
    set_name: '',
    category: 'General Surgery',
    items: [{ item_name: '', cat_no: '', size: '', quantity: 1 }]
  });

  useEffect(() => {
    const qItems = query(collection(db, 'items'), where('is_active', '==', true));
    const unsubscribeItems = onSnapshot(qItems, (snapshot) => {
      setItems(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'items'));

    const qSets = query(collection(db, 'sets'), where('is_active', '==', true));
    const unsubscribeSets = onSnapshot(qSets, (snapshot) => {
      setSets(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'sets'));

    return () => {
      unsubscribeItems();
      unsubscribeSets();
    };
  }, []);

  // --- Single Item Handlers ---
  const handleItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const now = new Date().toISOString();
      if (editingItem) {
        await updateDoc(doc(db, 'items', editingItem.id), {
          ...itemForm,
          updated_at: now
        });
      } else {
        const docRef = doc(collection(db, 'items'));
        await setDoc(docRef, {
          id: docRef.id,
          ...itemForm,
          status: 'Ready',
          created_at: now,
          created_by: profile?.uid,
          is_active: true
        });
      }
      setIsItemModalOpen(false);
      setEditingItem(null);
      setItemForm({ name: '', category: 'Single Instrument', cat_no: '', size: '', expiry_date: '', quantity: 1 });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'items');
    }
  };

  const deleteItem = async (id: string) => {
    if (!window.confirm('Are you sure you want to remove this item?')) return;
    try {
      await updateDoc(doc(db, 'items', id), { is_active: false });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `items/${id}`);
    }
  };

  // --- Set Handlers ---
  const addSetItem = () => {
    setSetForm({
      ...setForm,
      items: [...setForm.items, { item_name: '', cat_no: '', size: '', quantity: 1 }]
    });
  };

  const removeSetItem = (index: number) => {
    const newItems = [...setForm.items];
    newItems.splice(index, 1);
    setSetForm({ ...setForm, items: newItems });
  };

  const updateSetItem = (index: number, field: string, value: any) => {
    const newItems = [...setForm.items];
    newItems[index] = { ...newItems[index], [field]: value };
    setSetForm({ ...setForm, items: newItems });
  };

  const handleSetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const now = new Date().toISOString();
      if (editingSet) {
        await updateDoc(doc(db, 'sets', editingSet.id), {
          ...setForm,
          updated_at: now
        });
      } else {
        const docRef = doc(collection(db, 'sets'));
        await setDoc(docRef, {
          id: docRef.id,
          ...setForm,
          created_at: now,
          created_by: profile?.uid,
          is_active: true
        });
      }
      setIsSetModalOpen(false);
      setEditingSet(null);
      setSetForm({ set_name: '', category: 'General Surgery', items: [{ item_name: '', cat_no: '', size: '', quantity: 1 }] });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'sets');
    }
  };

  const deleteSet = async (id: string) => {
    if (!window.confirm('Are you sure you want to remove this set?')) return;
    try {
      await updateDoc(doc(db, 'sets', id), { is_active: false });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `sets/${id}`);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'items' | 'sets' | 'set-items') => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsAIProcessing(true);
    try {
      const imageDatas = await Promise.all(
        Array.from(files).map((file: File) => {
          return new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.readAsDataURL(file);
          });
        })
      );

      if (type === 'items') {
        const category = getCategoryFromTab(activeTab);
        const extracted = await extractInventoryItems(imageDatas, category);
        
        const now = new Date().toISOString();
        for (const item of extracted) {
          const docRef = doc(collection(db, 'items'));
          await setDoc(docRef, {
            id: docRef.id,
            name: item.name,
            category: category,
            cat_no: item.cat_no || '',
            size: '',
            expiry_date: '',
            quantity: item.quantity || 1,
            status: 'Ready',
            created_at: now,
            created_by: profile?.uid,
            is_active: true
          });
        }
        setIsItemUploadModalOpen(false);
      } else if (type === 'sets') {
        if (!bulkSetType) {
          alert("Please enter a Set Type first.");
          setIsAIProcessing(false);
          return;
        }
        const extracted = await extractInventorySets(imageDatas);
        const now = new Date().toISOString();
        for (const set of extracted) {
          const docRef = doc(collection(db, 'sets'));
          await setDoc(docRef, {
            id: docRef.id,
            set_name: set.set_name,
            category: bulkSetType,
            items: (set.items || []).map((i: any) => ({
              item_name: i.item_name,
              cat_no: i.cat_no || '',
              size: '',
              quantity: i.quantity || 1
            })),
            created_at: now,
            created_by: profile?.uid,
            is_active: true
          });
        }
        setIsSetUploadModalOpen(false);
        setBulkSetType('');
      } else if (type === 'set-items') {
        const extracted = await extractSetItems(imageDatas);
        setSetForm({
          ...setForm,
          items: [...setForm.items, ...extracted.map((i: any) => ({
            item_name: i.item_name,
            cat_no: i.cat_no || '',
            size: '',
            quantity: i.quantity || 1
          }))].filter(i => i.item_name) // Remove empty initial item if any
        });
      }
    } catch (error) {
      console.error(error);
      alert(error instanceof Error ? error.message : "Failed to process images");
    } finally {
      setIsAIProcessing(false);
      // Reset input
      e.target.value = '';
    }
  };

  const getCategoryFromTab = (tab: TabType) => {
    switch (tab) {
      case 'single': return 'Single Instrument';
      case 'linen': return 'Linen';
      case 'dressing': return 'Dressing Material';
      case 'implant': return 'Implant';
      default: return 'Single Instrument';
    }
  };

  const filteredItems = items.filter(i => {
    const matchesSearch = i.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          i.cat_no?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = i.category === getCategoryFromTab(activeTab);
    return matchesSearch && matchesCategory;
  });

  const filteredSets = sets.filter(s => 
    s.set_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-medical-blue flex items-center gap-2">
            <Box className="h-6 w-6" /> Inventory Management
          </h1>
          <p className="text-gray-500 font-medium">Manage instruments, sets, linen, and dressing materials</p>
        </div>
        <div className="flex gap-2">
          {activeTab !== 'sets' ? (
            <Button onClick={() => setIsItemUploadModalOpen(true)} className="gap-2 bg-medical-blue">
              <Plus className="h-4 w-4" /> Add {getCategoryFromTab(activeTab)}
            </Button>
          ) : (
            <Button onClick={() => setIsSetUploadModalOpen(true)} className="gap-2 bg-medical-blue">
              <Plus className="h-4 w-4" /> Create New Set
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200 overflow-x-auto">
        <button
          onClick={() => setActiveTab('single')}
          className={cn(
            "px-6 py-3 text-sm font-bold transition-all border-b-2 whitespace-nowrap",
            activeTab === 'single' 
              ? "border-medical-blue text-medical-blue" 
              : "border-transparent text-gray-400 hover:text-gray-600"
          )}
        >
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4" /> Single Items
          </div>
        </button>
        <button
          onClick={() => setActiveTab('sets')}
          className={cn(
            "px-6 py-3 text-sm font-bold transition-all border-b-2 whitespace-nowrap",
            activeTab === 'sets' 
              ? "border-medical-blue text-medical-blue" 
              : "border-transparent text-gray-400 hover:text-gray-600"
          )}
        >
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4" /> Instrument Sets
          </div>
        </button>
        <button
          onClick={() => setActiveTab('linen')}
          className={cn(
            "px-6 py-3 text-sm font-bold transition-all border-b-2 whitespace-nowrap",
            activeTab === 'linen' 
              ? "border-medical-blue text-medical-blue" 
              : "border-transparent text-gray-400 hover:text-gray-600"
          )}
        >
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4" /> Linen
          </div>
        </button>
        <button
          onClick={() => setActiveTab('dressing')}
          className={cn(
            "px-6 py-3 text-sm font-bold transition-all border-b-2 whitespace-nowrap",
            activeTab === 'dressing' 
              ? "border-medical-blue text-medical-blue" 
              : "border-transparent text-gray-400 hover:text-gray-600"
          )}
        >
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4" /> Dressing Material
          </div>
        </button>
        <button
          onClick={() => setActiveTab('implant')}
          className={cn(
            "px-6 py-3 text-sm font-bold transition-all border-b-2 whitespace-nowrap",
            activeTab === 'implant' 
              ? "border-medical-blue text-medical-blue" 
              : "border-transparent text-gray-400 hover:text-gray-600"
          )}
        >
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4" /> Implant
          </div>
        </button>
      </div>

      {/* Search */}
      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input 
            placeholder={`Search ${activeTab === 'single' ? 'items' : 'sets'}...`} 
            className="pl-9 bg-gray-50 border-none"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      {/* Content */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden max-h-[600px] overflow-y-auto no-scrollbar">
        {activeTab !== 'sets' ? (
          <table className="medical-table">
            <thead>
              <tr>
                <th>Item Name</th>
                <th>Category</th>
                <th>Cat No</th>
                <th>Size</th>
                <th>Expiry</th>
                <th>Stock</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-bold text-gray-900">{item.name}</TableCell>
                  <TableCell>
                    <span className="px-2 py-1 rounded-full text-[10px] font-bold uppercase bg-blue-50 text-medical-blue">
                      {item.category}
                    </span>
                  </TableCell>
                  <TableCell className="font-mono text-sm text-gray-500">{item.cat_no || '-'}</TableCell>
                  <TableCell>{item.size || '-'}</TableCell>
                  <TableCell className="text-gray-500">
                    {item.expiry_date ? format(new Date(item.expiry_date), 'MMM dd, yyyy') : '-'}
                  </TableCell>
                  <TableCell className="font-bold">{item.quantity}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="icon" onClick={() => { setEditingItem(item); setItemForm(item); setIsItemModalOpen(true); }}>
                        <Edit className="h-4 w-4 text-gray-400" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => deleteItem(item.id)}>
                        <Trash2 className="h-4 w-4 text-medical-danger" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filteredItems.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-12 text-gray-400">No items found.</TableCell>
                </TableRow>
              )}
            </tbody>
          </table>
        ) : (
          <table className="medical-table">
            <thead>
              <tr>
                <th>Set Name</th>
                <th>Type / Category</th>
                <th>Items Count</th>
                <th>Created At</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredSets.map((set) => (
                <TableRow key={set.id}>
                  <TableCell className="font-bold text-gray-900">{set.set_name}</TableCell>
                  <TableCell>
                    <span className="px-2 py-1 rounded-full text-[10px] font-bold uppercase bg-blue-50 text-medical-blue">
                      {set.category}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <ClipboardList className="h-4 w-4 text-gray-400" />
                      <span className="font-medium">{set.items?.length || 0} items</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-gray-500 text-sm">
                    {format(new Date(set.created_at), 'MMM dd, yyyy')}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="icon" onClick={() => { setEditingSet(set); setSetForm(set); setIsSetModalOpen(true); }}>
                        <Edit className="h-4 w-4 text-gray-400" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => deleteSet(set.id)}>
                        <Trash2 className="h-4 w-4 text-medical-danger" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filteredSets.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-12 text-gray-400">No sets found.</TableCell>
                </TableRow>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Item Modal */}
      <Modal isOpen={isItemModalOpen} onClose={() => setIsItemModalOpen(false)} title={editingItem ? "Edit Item" : "Add New Item"}>
        <form onSubmit={handleItemSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1.5">Item Name</label>
              <Input required value={itemForm.name} onChange={e => setItemForm({...itemForm, name: e.target.value})} className="bg-gray-50 border-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1.5">Category</label>
              <Select value={itemForm.category} onChange={e => setItemForm({...itemForm, category: e.target.value})} className="bg-gray-50 border-none">
                <option value="Single Instrument">Single Instrument</option>
                <option value="Linen">Linen</option>
                <option value="Dressing Material">Dressing Material</option>
                <option value="Implant">Implant</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1.5">Catalog No (Cat No)</label>
              <Input value={itemForm.cat_no} onChange={e => setItemForm({...itemForm, cat_no: e.target.value})} className="bg-gray-50 border-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1.5">Size</label>
              <Input value={itemForm.size} onChange={e => setItemForm({...itemForm, size: e.target.value})} className="bg-gray-50 border-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1.5">Expiry Date</label>
              <Input type="date" value={itemForm.expiry_date} onChange={e => setItemForm({...itemForm, expiry_date: e.target.value})} className="bg-gray-50 border-none" />
            </div>
          </div>
          <div className="pt-6 flex justify-end gap-3 border-t">
            <Button type="button" variant="outline" onClick={() => setIsItemModalOpen(false)}>Cancel</Button>
            <Button type="submit" className="bg-medical-blue">{editingItem ? "Update Item" : "Save Item"}</Button>
          </div>
        </form>
      </Modal>

      {/* Set Modal */}
      <Modal isOpen={isSetModalOpen} onClose={() => setIsSetModalOpen(false)} title={editingSet ? "Edit Instrument Set" : "Create Instrument Set"} className="max-w-4xl">
        <form onSubmit={handleSetSubmit} className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1.5">Set Name</label>
              <Input required value={setForm.set_name} onChange={e => setSetForm({...setForm, set_name: e.target.value})} placeholder="e.g. Major Surgery Set" className="bg-gray-50 border-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1.5">Set Type / Category</label>
              <Input required value={setForm.category} onChange={e => setSetForm({...setForm, category: e.target.value})} placeholder="e.g. Orthopedics" className="bg-gray-50 border-none" />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-medical-blue" /> Set Contents
              </h4>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" className="gap-2 border-dashed relative overflow-hidden">
                  <Upload className="h-3 w-3" /> AI Bulk Add Items
                  <input 
                    type="file" 
                    multiple 
                    accept="image/*" 
                    className="absolute inset-0 opacity-0 cursor-pointer" 
                    onChange={(e) => handleImageUpload(e, 'set-items')}
                    disabled={isAIProcessing}
                  />
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={addSetItem} className="gap-2 border-dashed">
                  <Plus className="h-3 w-3" /> Add Item Manually
                </Button>
              </div>
            </div>

            {isAIProcessing && (
              <div className="bg-blue-50 p-3 rounded-lg flex items-center gap-3 text-medical-blue text-sm font-medium animate-pulse">
                <Loader2 className="h-4 w-4 animate-spin" />
                AI is scanning your images...
              </div>
            )}

            <div className="border rounded-xl overflow-hidden max-h-[400px] overflow-y-auto no-scrollbar">
              <table className="medical-table">
                <thead>
                  <tr>
                    <th>Item Name</th>
                    <th>Cat No</th>
                    <th>Size</th>
                    <th className="w-24">Qty</th>
                    <th className="w-12"></th>
                  </tr>
                </thead>
                <tbody>
                  {setForm.items.map((item, idx) => (
                    <tr key={idx}>
                      <td>
                        <Input 
                          required 
                          value={item.item_name} 
                          onChange={e => updateSetItem(idx, 'item_name', e.target.value)} 
                          placeholder="Instrument name"
                          className="bg-transparent border-none focus:ring-0 h-8"
                        />
                      </td>
                      <td>
                        <Input 
                          value={item.cat_no} 
                          onChange={e => updateSetItem(idx, 'cat_no', e.target.value)} 
                          placeholder="Cat No"
                          className="bg-transparent border-none focus:ring-0 h-8 font-mono text-xs"
                        />
                      </td>
                      <td>
                        <Input 
                          value={item.size} 
                          onChange={e => updateSetItem(idx, 'size', e.target.value)} 
                          placeholder="Size"
                          className="bg-transparent border-none focus:ring-0 h-8"
                        />
                      </td>
                      <td>
                        <Input 
                          type="number" 
                          min="1" 
                          value={item.quantity} 
                          onChange={e => updateSetItem(idx, 'quantity', Number(e.target.value))} 
                          className="bg-transparent border-none focus:ring-0 h-8 font-bold"
                        />
                      </td>
                      <td>
                        <button 
                          type="button" 
                          onClick={() => removeSetItem(idx)}
                          className="text-gray-300 hover:text-medical-danger transition-colors"
                          disabled={setForm.items.length === 1}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pt-6 flex justify-end gap-3 border-t">
            <Button type="button" variant="outline" onClick={() => setIsSetModalOpen(false)}>Cancel</Button>
            <Button type="submit" className="bg-medical-blue px-8">{editingSet ? "Update Set" : "Create Set"}</Button>
          </div>
        </form>
      </Modal>

      {/* Item Upload Choice Modal */}
      <Modal isOpen={isItemUploadModalOpen} onClose={() => setIsItemUploadModalOpen(false)} title={`Add ${getCategoryFromTab(activeTab)}`}>
        <div className="grid grid-cols-1 gap-4 py-4">
          <button
            onClick={() => {
              setEditingItem(null);
              setItemForm({ name: '', category: getCategoryFromTab(activeTab), cat_no: '', size: '', expiry_date: '', quantity: 1 });
              setIsItemUploadModalOpen(false);
              setIsItemModalOpen(true);
            }}
            className="flex items-center gap-4 p-6 border-2 border-gray-100 rounded-xl hover:border-medical-blue hover:bg-blue-50 transition-all text-left group"
          >
            <div className="p-3 bg-gray-100 rounded-lg group-hover:bg-medical-blue group-hover:text-white transition-colors">
              <Edit className="h-6 w-6" />
            </div>
            <div>
              <p className="font-bold text-gray-900">Manual Entry</p>
              <p className="text-xs text-gray-500">Enter item details one by one manually</p>
            </div>
          </button>

          <div className="relative">
            <button
              className={cn(
                "w-full flex items-center gap-4 p-6 border-2 border-gray-100 rounded-xl transition-all text-left group",
                isAIProcessing ? "opacity-50 cursor-not-allowed" : "hover:border-medical-blue hover:bg-blue-50"
              )}
            >
              <div className="p-3 bg-gray-100 rounded-lg group-hover:bg-medical-blue group-hover:text-white transition-colors">
                {isAIProcessing ? <Loader2 className="h-6 w-6 animate-spin" /> : <ImageIcon className="h-6 w-6" />}
              </div>
              <div>
                <p className="font-bold text-gray-900">AI Bulk Upload via Images</p>
                <p className="text-xs text-gray-500">Upload Excel screenshots to automatically add multiple items</p>
              </div>
              <input 
                type="file" 
                multiple 
                accept="image/*" 
                className="absolute inset-0 opacity-0 cursor-pointer" 
                onChange={(e) => handleImageUpload(e, 'items')}
                disabled={isAIProcessing}
              />
            </button>
          </div>
        </div>
      </Modal>

      {/* Set Upload Choice Modal */}
      <Modal isOpen={isSetUploadModalOpen} onClose={() => setIsSetUploadModalOpen(false)} title="Create Instrument Set">
        <div className="grid grid-cols-1 gap-4 py-4">
          <button
            onClick={() => {
              setEditingSet(null);
              setSetForm({ set_name: '', category: 'General Surgery', items: [{ item_name: '', cat_no: '', size: '', quantity: 1 }] });
              setIsSetUploadModalOpen(false);
              setIsSetModalOpen(true);
            }}
            className="flex items-center gap-4 p-6 border-2 border-gray-100 rounded-xl hover:border-medical-blue hover:bg-blue-50 transition-all text-left group"
          >
            <div className="p-3 bg-gray-100 rounded-lg group-hover:bg-medical-blue group-hover:text-white transition-colors">
              <Layers className="h-6 w-6" />
            </div>
            <div>
              <p className="font-bold text-gray-900">Manual Creation</p>
              <p className="text-xs text-gray-500">Create a single set and add its contents manually</p>
            </div>
          </button>

          <div className="space-y-4 p-6 border-2 border-gray-100 rounded-xl hover:border-medical-blue hover:bg-blue-50 transition-all group">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-gray-100 rounded-lg group-hover:bg-medical-blue group-hover:text-white transition-colors">
                {isAIProcessing ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
              </div>
              <div>
                <p className="font-bold text-gray-900">AI Bulk Set Creation</p>
                <p className="text-xs text-gray-500">Upload Excel screenshots of set names to create multiple sets</p>
              </div>
            </div>
            
            <div className="space-y-2 pt-2">
              <label className="block text-[10px] font-bold text-gray-400 uppercase">Set Type / Category (Manual Entry Required)</label>
              <Input 
                placeholder="e.g. Orthopedics, General Surgery" 
                value={bulkSetType}
                onChange={(e) => setBulkSetType(e.target.value)}
                className="bg-white"
              />
            </div>

            <div className="relative pt-2">
              <Button className="w-full bg-medical-blue gap-2" disabled={!bulkSetType || isAIProcessing}>
                {isAIProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
                Select Images & Start AI Scan
              </Button>
              <input 
                type="file" 
                multiple 
                accept="image/*" 
                className={cn(
                  "absolute inset-0 opacity-0",
                  (!bulkSetType || isAIProcessing) ? "cursor-not-allowed" : "cursor-pointer"
                )}
                onChange={(e) => handleImageUpload(e, 'sets')}
                disabled={!bulkSetType || isAIProcessing}
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

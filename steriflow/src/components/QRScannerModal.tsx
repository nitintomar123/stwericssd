import React, { useEffect, useRef, useState } from 'react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { doc, getDoc, updateDoc, addDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuthStore } from '../store/useAuthStore';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import { Loader2, CheckCircle2, AlertCircle, ArrowRight, Package, ClipboardCheck, Thermometer, Truck } from 'lucide-react';
import { format } from 'date-fns';

interface QRScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function QRScannerModal({ isOpen, onClose }: QRScannerModalProps) {
  const [scannedId, setScannedId] = useState<string | null>(null);
  const [itemData, setItemData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  const { profile } = useAuthStore();

  useEffect(() => {
    if (isOpen && !scannedId) {
      const scanner = new Html5QrcodeScanner(
        "reader",
        { fps: 10, qrbox: { width: 250, height: 250 } },
        /* verbose= */ false
      );

      scanner.render((decodedText) => {
        setScannedId(decodedText);
        scanner.clear();
      }, (err) => {
        // console.warn(err);
      });

      scannerRef.current = scanner;
    }

    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(e => console.error("Failed to clear scanner", e));
      }
    };
  }, [isOpen, scannedId]);

  useEffect(() => {
    if (scannedId) {
      fetchItemDetails(scannedId);
    }
  }, [scannedId]);

  const fetchItemDetails = async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      // Try searching by tracking_id first if it's 4 digits
      if (id.length === 4 && /^\d+$/.test(id)) {
        const q = query(collection(db, 'transactions'), where('tracking_id', '==', id));
        const querySnapshot = await getDocs(q);
        if (!querySnapshot.empty) {
          const docSnap = querySnapshot.docs[0];
          setItemData({ id: docSnap.id, ...docSnap.data() });
          setLoading(false);
          return;
        }
      }

      // Fallback to Firestore ID
      const docRef = doc(db, 'transactions', id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        setItemData({ id: docSnap.id, ...docSnap.data() });
      } else {
        setError("Invalid QR Code: Item not found in database.");
      }
    } catch (err) {
      setError("Error fetching item details.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const getNextStatus = (currentStatus: string) => {
    const workflow = [
      'Pending', 'Received', 'Washing', 'Assembling', 'Packaging', 
      'Sterilizing', 'Ready', 'Issued', 'Dispatched', 'Accepted', 'Used'
    ];
    const currentIndex = workflow.indexOf(currentStatus);
    if (currentIndex !== -1 && currentIndex < workflow.length - 1) {
      return workflow[currentIndex + 1];
    }
    return null;
  };

  const handleMoveToNext = async () => {
    if (!itemData || !profile) return;
    const nextStatus = getNextStatus(itemData.status);
    if (!nextStatus) return;

    setLoading(true);
    try {
      const docRef = doc(db, 'transactions', itemData.id);
      await updateDoc(docRef, {
        status: nextStatus,
        [`${nextStatus.toLowerCase()}_timestamp`]: new Date().toISOString(),
        [`${nextStatus.toLowerCase()}_by`]: profile.uid,
        [`${nextStatus.toLowerCase()}_by_name`]: profile.name
      });

      await addDoc(collection(db, 'logs'), {
        action: `Moved to ${nextStatus} (via QR)`,
        details: `${itemData.set_name} moved to ${nextStatus} after QR scan`,
        tracking_id: itemData.tracking_id || '',
        user_uid: profile.uid,
        user_name: profile.name,
        employee_id: profile.employee_id,
        timestamp: new Date().toISOString()
      });

      // Refresh data
      await fetchItemDetails(itemData.id);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `transactions/${itemData.id}`);
    } finally {
      setLoading(false);
    }
  };

  const resetScanner = () => {
    setScannedId(null);
    setItemData(null);
    setError(null);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'Received': return <ClipboardCheck className="h-5 w-5" />;
      case 'Washing': return <Loader2 className="h-5 w-5 animate-spin" />;
      case 'Packaging': return <Package className="h-5 w-5" />;
      case 'Sterilizing': return <Thermometer className="h-5 w-5" />;
      case 'Ready': return <CheckCircle2 className="h-5 w-5" />;
      case 'Dispatched': return <Truck className="h-5 w-5" />;
      default: return <ArrowRight className="h-5 w-5" />;
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="QR Scanner" className="max-w-md">
      {!scannedId ? (
        <div className="space-y-4">
          <div id="reader" className="overflow-hidden rounded-lg border-2 border-dashed border-gray-200"></div>
          <p className="text-center text-sm text-gray-500">Align the QR code within the frame to scan</p>
        </div>
      ) : (
        <div className="space-y-6">
          {loading ? (
            <div className="flex flex-col items-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-medical-blue" />
              <p className="mt-4 text-gray-500">Fetching details...</p>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center py-8 text-center">
              <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
              <p className="text-gray-900 font-medium">{error}</p>
              <Button variant="outline" onClick={resetScanner} className="mt-6">
                Try Again
              </Button>
            </div>
          ) : itemData && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-300">
              <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 mb-6">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 bg-white rounded-lg shadow-sm">
                    <Package className="h-6 w-6 text-medical-blue" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-900">{itemData.set_name}</h3>
                    <p className="text-xs text-gray-500">
                      {itemData.tracking_id ? `Tracking ID: ${itemData.tracking_id}` : `ID: ${itemData.id}`}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 mt-4">
                  <div className="bg-white/60 p-2 rounded-lg">
                    <p className="text-[10px] uppercase font-bold text-gray-400">Department</p>
                    <p className="text-sm font-medium text-gray-700">{itemData.department}</p>
                  </div>
                  <div className="bg-white/60 p-2 rounded-lg">
                    <p className="text-[10px] uppercase font-bold text-gray-400">Current Status</p>
                    <div className="flex items-center gap-1 text-medical-blue">
                      {getStatusIcon(itemData.status)}
                      <p className="text-sm font-bold">{itemData.status}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="text-sm font-bold text-gray-900 px-1">Set Contents</h4>
                <div className="max-h-40 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
                  {itemData.items?.map((item: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg text-sm">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-gray-400">{idx + 1}.</span>
                        <span className="text-gray-700">{item.item_name}</span>
                      </div>
                      <span className="font-bold text-medical-blue">x{item.quantity}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-6 flex flex-col gap-3">
                {getNextStatus(itemData.status) && (
                  <Button 
                    onClick={handleMoveToNext}
                    className="w-full bg-medical-blue hover:bg-blue-700 h-12 text-lg shadow-lg shadow-blue-200"
                  >
                    Move to {getNextStatus(itemData.status)}
                  </Button>
                )}
                <Button variant="outline" onClick={resetScanner} className="w-full">
                  Scan Another
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

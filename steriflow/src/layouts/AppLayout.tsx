import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuthStore, DEPARTMENTS } from '../store/useAuthStore';
import { 
  LayoutDashboard, 
  Package, 
  Layers, 
  Users, 
  Settings, 
  LogOut,
  Menu,
  Bell,
  Search,
  Activity,
  Stethoscope,
  ClipboardList,
  RotateCcw,
  AlertTriangle,
  X,
  Box
} from 'lucide-react';
import { auth, db } from '../firebase';
import { collection, query, onSnapshot, where, orderBy, limit } from 'firebase/firestore';
import { cn } from '../lib/utils';
import { format } from 'date-fns';
import { Button } from '../components/ui/Button';

import { QRScannerModal } from '../components/QRScannerModal';
import { QrCode } from 'lucide-react';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const { profile, logout } = useAuthStore();
  const location = useLocation();
  const [notifications, setNotifications] = useState<any[]>([]);

  useEffect(() => {
    if (!profile) return;
    
    const isCSSD = ['Admin', 'Manager', 'Incharge', 'Staff'].includes(profile.role);
    if (!isCSSD) return;

    const q = query(
      collection(db, 'transactions'), 
      where('status', '==', 'Pending'),
      orderBy('timestamp', 'desc'),
      limit(5)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const data = change.doc.data();
          // Only show notification if it's recent (last 10 seconds) to avoid spam on load
          const itemTime = new Date(data.timestamp).getTime();
          const now = new Date().getTime();
          if (now - itemTime < 10000) {
            setNotifications(prev => [{ id: change.doc.id, ...data }, ...prev]);
            
            // Auto dismiss after 5 seconds
            setTimeout(() => {
              setNotifications(prev => prev.filter(n => n.id !== change.doc.id));
            }, 5000);
          }
        }
      });
    });

    return () => unsubscribe();
  }, [profile]);

  const removeNotification = (id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  };

  const handleLogout = async () => {
    await auth.signOut();
    logout();
  };

  const navItems = [
    { name: 'Workflow', path: '/dashboard', icon: LayoutDashboard, roles: ['Admin', 'Manager', 'Incharge', 'Staff'] },
    { name: 'Dept Dashboard', path: '/department-dashboard', icon: Stethoscope, roles: [...DEPARTMENTS] },
    { name: 'Dept Requests', path: '/department-requests', icon: ClipboardList, roles: ['Admin', 'Manager', 'Incharge', ...DEPARTMENTS] },
    { name: 'Return Logs', path: '/return-logs', icon: RotateCcw, roles: ['Admin', 'Manager', 'Incharge', ...DEPARTMENTS] },
    { name: 'Inventory', path: '/inventory', icon: Box, roles: ['Admin', 'Manager', 'Incharge', 'Staff'] },
    { name: 'Users', path: '/users', icon: Users, roles: ['Admin', 'Manager', 'Incharge'] },
    { name: 'Activity Logs', path: '/logs', icon: Activity, roles: ['Admin', 'Manager', 'Incharge'] },
  ];

  const allowedNavItems = navItems.filter(item => profile && item.roles.includes(profile.role));

  return (
    <div className="min-h-screen bg-soft-grey flex">
      {/* Sidebar */}
      <aside className={cn(
        "bg-white border-r border-gray-200 transition-all duration-300 flex flex-col shadow-sm",
        isSidebarOpen ? "w-64" : "w-20"
      )}>
        <div className="h-16 flex items-center justify-center border-b border-gray-100 px-4">
          <div className="flex items-center gap-2 text-medical-blue font-bold text-xl tracking-tight">
            <div className="p-1.5 bg-blue-50 rounded-lg">
              <Package className="h-6 w-6" />
            </div>
            {isSidebarOpen && <span>SteriFlow</span>}
          </div>
        </div>

        <nav className="flex-1 py-6 px-3 space-y-1.5 overflow-y-auto">
          {allowedNavItems.map((item) => {
            const isActive = location.pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 group",
                  isActive 
                    ? "bg-medical-blue text-white shadow-md shadow-blue-200" 
                    : "text-gray-500 hover:bg-blue-50 hover:text-medical-blue"
                )}
                title={!isSidebarOpen ? item.name : undefined}
              >
                <item.icon className={cn("h-5 w-5 shrink-0", isActive ? "text-white" : "group-hover:text-medical-blue")} />
                {isSidebarOpen && <span className="font-medium text-sm">{item.name}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-gray-100 bg-gray-50/50">
          <div className={cn("flex items-center gap-3", !isSidebarOpen && "justify-center")}>
            <div className="h-10 w-10 rounded-full bg-blue-100 text-medical-blue flex items-center justify-center font-bold shrink-0 border-2 border-white shadow-sm">
              {profile?.name?.charAt(0) || 'U'}
            </div>
            {isSidebarOpen && (
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-gray-900 truncate">{profile?.name}</p>
                <p className="text-[10px] uppercase tracking-widest font-bold text-gray-400 truncate">{profile?.role}</p>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header className="h-16 bg-white border-b border-gray-100 flex items-center justify-between px-4 lg:px-8 shadow-sm z-10">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-2 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden md:flex items-center relative">
              <Search className="h-4 w-4 absolute left-3 text-gray-400" />
              <input 
                type="text" 
                placeholder="Search items, sets..." 
                className="pl-9 pr-4 py-2 bg-gray-50 border-none rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-medical-blue/20 w-64 transition-all"
              />
            </div>
            <Button 
              onClick={() => setIsScannerOpen(true)}
              className="flex items-center gap-2 bg-medical-blue hover:bg-blue-700 h-10 px-4 text-sm font-bold shadow-md shadow-blue-100"
            >
              <QrCode className="h-4 w-4" />
              Scan QR
            </Button>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:flex flex-col items-end mr-2">
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">Employee ID</p>
              <p className="text-sm font-bold text-medical-blue">{profile?.employee_id}</p>
            </div>
            <button className="p-2 rounded-full hover:bg-gray-100 text-gray-400 relative transition-colors">
              <Bell className="h-5 w-5" />
              <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-medical-danger border-2 border-white"></span>
            </button>
            <div className="h-8 w-px bg-gray-100 mx-1"></div>
            <button 
              onClick={handleLogout}
              className="flex items-center gap-2 text-sm font-bold text-gray-500 hover:text-medical-danger p-2 rounded-lg hover:bg-red-50 transition-all"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto flex flex-col relative">
          <div className="flex-1 p-4 lg:p-8">
            {children}
          </div>
          
          {/* Notifications Container */}
          <div className="fixed bottom-6 right-6 z-50 space-y-3">
            {notifications.map(notif => (
              <div key={notif.id} className="bg-white border-l-4 border-medical-warning shadow-xl rounded-lg p-4 w-80 flex items-start justify-between animate-in slide-in-from-right-8 border border-gray-100">
                <div className="flex gap-3">
                  <div className="p-2 bg-yellow-50 rounded-lg shrink-0">
                    <AlertTriangle className="h-5 w-5 text-medical-warning" />
                  </div>
                  <div>
                    <p className="font-bold text-gray-900 text-sm leading-tight">{notif.set_name} is coming</p>
                    <p className="text-xs text-gray-500 mt-0.5">From: {notif.department}</p>
                    <p className="text-[10px] text-gray-400 mt-2 font-medium">
                      Sent by {notif.sent_by_name} • {format(new Date(notif.timestamp), 'HH:mm')}
                    </p>
                  </div>
                </div>
                <button onClick={() => removeNotification(notif.id)} className="text-gray-300 hover:text-gray-500 transition-colors">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          
          <QRScannerModal 
            isOpen={isScannerOpen} 
            onClose={() => setIsScannerOpen(false)} 
          />
        </main>
      </div>
    </div>
  );
}

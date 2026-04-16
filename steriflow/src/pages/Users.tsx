import React, { useEffect, useState } from 'react';
import { collection, query, onSnapshot, where, addDoc, updateDoc, doc, setDoc } from 'firebase/firestore';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { auth, db, secondaryAuth } from '../firebase';
import { useAuthStore, DEPARTMENTS } from '../store/useAuthStore';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/Table';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { Plus, Search, Trash2, UserPlus, ShieldCheck } from 'lucide-react';
import { cn } from '../lib/utils';

export default function Users() {
  const { profile } = useAuthStore();
  const [users, setUsers] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<any>(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    employee_id: '',
    password: '',
    confirmPassword: '',
    role: 'Staff'
  });

  useEffect(() => {
    const q = query(collection(db, 'users'), where('is_active', '==', true));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setUsers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => handleFirestoreError(error, OperationType.GET, 'users'));
    return () => unsubscribe();
  }, []);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    if (newUser.password !== newUser.confirmPassword) {
      setError('Passwords do not match');
      setIsSubmitting(false);
      return;
    }

    try {
      // Create user in Firebase Auth using secondary app to prevent signing out admin
      const userCredential = await createUserWithEmailAndPassword(secondaryAuth, newUser.email, newUser.password);
      const uid = userCredential.user.uid;
      
      // Sign out the secondary auth immediately
      await secondaryAuth.signOut();

      // Create user in Firestore
      await setDoc(doc(db, 'users', uid), {
        uid,
        name: newUser.name,
        email: newUser.email,
        employee_id: newUser.employee_id,
        role: newUser.role,
        created_at: new Date().toISOString(),
        is_active: true
      });

      // Create employee_emails mapping
      await setDoc(doc(db, 'employee_emails', newUser.employee_id), {
        email: newUser.email
      });

      // Log action
      await addDoc(collection(db, 'logs'), {
        action: 'Created User',
        details: `Created user ${newUser.name} (${newUser.employee_id}) with role ${newUser.role}`,
        user_uid: profile?.uid,
        user_name: profile?.name,
        employee_id: profile?.employee_id,
        timestamp: new Date().toISOString()
      });

      setIsAddModalOpen(false);
      setNewUser({ name: '', email: '', employee_id: '', password: '', confirmPassword: '', role: 'Staff' });
    } catch (err: any) {
      setError(err.message || 'Failed to create user');
      handleFirestoreError(err, OperationType.CREATE, 'users');
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmDelete = (user: any) => {
    setUserToDelete(user);
    setIsDeleteModalOpen(true);
  };

  const handleDelete = async () => {
    if (!userToDelete) return;
    try {
      await updateDoc(doc(db, 'users', userToDelete.id), { is_active: false });
      
      await addDoc(collection(db, 'logs'), {
        action: 'Disabled User',
        details: `Disabled user ${userToDelete.name}`,
        user_uid: profile?.uid,
        user_name: profile?.name,
        employee_id: profile?.employee_id,
        timestamp: new Date().toISOString()
      });
      setIsDeleteModalOpen(false);
      setUserToDelete(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userToDelete.id}`);
    }
  };

  const filteredUsers = users.filter(user => 
    user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    user.employee_id.toLowerCase().includes(searchTerm.toLowerCase()) ||
    user.role.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-medical-blue flex items-center gap-2">
            <ShieldCheck className="h-6 w-6" /> User Management
          </h1>
          <p className="text-gray-500 font-medium">Manage staff access and hospital roles</p>
        </div>
        <Button onClick={() => setIsAddModalOpen(true)} className="gap-2 bg-medical-blue shadow-md hover:shadow-lg transition-all">
          <UserPlus className="h-4 w-4" /> Add New User
        </Button>
      </div>

      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input 
            placeholder="Search by name, ID, or role..." 
            className="pl-9 bg-gray-50 border-none focus:ring-2 focus:ring-medical-blue/20"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="medical-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Employee ID</th>
              <th>Email</th>
              <th>Role</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="font-bold text-gray-900">{user.name}</TableCell>
                <TableCell className="font-mono text-sm text-gray-500">{user.employee_id}</TableCell>
                <TableCell className="text-gray-600">{user.email}</TableCell>
                <TableCell>
                  <span className={cn(
                    "px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider",
                    ['Admin', 'Manager', 'Incharge'].includes(user.role) 
                      ? "bg-blue-50 text-medical-blue border border-blue-100" 
                      : "bg-gray-50 text-gray-500 border border-gray-100"
                  )}>
                    {user.role}
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  <Button 
                    variant="ghost" 
                    size="icon"
                    className="text-medical-danger hover:text-red-700 hover:bg-red-50 rounded-lg"
                    onClick={() => confirmDelete(user)}
                    disabled={user.id === profile?.uid}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {filteredUsers.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-12 text-gray-400 font-medium">
                  No users found matching your search.
                </TableCell>
              </TableRow>
            )}
          </tbody>
        </table>
      </div>

      {/* Add User Modal */}
      <Modal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} title="Create New Account">
        <form onSubmit={handleAddUser} className="space-y-4">
          {error && <div className="p-3 bg-red-50 text-medical-danger text-xs font-bold rounded-lg border border-red-100">{error}</div>}
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5 ml-1">Full Name</label>
              <Input required value={newUser.name} onChange={e => setNewUser({...newUser, name: e.target.value})} className="bg-gray-50 border-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5 ml-1">Employee ID</label>
              <Input required value={newUser.employee_id} onChange={e => setNewUser({...newUser, employee_id: e.target.value})} className="bg-gray-50 border-none" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5 ml-1">Email Address</label>
            <Input type="email" required value={newUser.email} onChange={e => setNewUser({...newUser, email: e.target.value})} className="bg-gray-50 border-none" />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5 ml-1">Hospital Role / Department</label>
            <Select value={newUser.role} onChange={e => setNewUser({...newUser, role: e.target.value})} className="bg-gray-50 border-none">
              <optgroup label="CSSD Management">
                <option value="Admin">Admin</option>
                <option value="Manager">Manager</option>
                <option value="Incharge">Incharge</option>
                <option value="Staff">Staff</option>
              </optgroup>
              <optgroup label="Hospital Departments">
                {DEPARTMENTS.map(dept => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </optgroup>
            </Select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5 ml-1">Password</label>
              <Input type="password" minLength={8} required value={newUser.password} onChange={e => setNewUser({...newUser, password: e.target.value})} className="bg-gray-50 border-none" />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5 ml-1">Confirm Password</label>
              <Input type="password" minLength={8} required value={newUser.confirmPassword} onChange={e => setNewUser({...newUser, confirmPassword: e.target.value})} className="bg-gray-50 border-none" />
            </div>
          </div>

          <div className="pt-6 flex justify-end gap-3 border-t">
            <Button type="button" variant="outline" onClick={() => setIsAddModalOpen(false)} className="px-6">Cancel</Button>
            <Button type="submit" disabled={isSubmitting} className="bg-medical-blue px-8 shadow-md hover:shadow-lg transition-all">
              {isSubmitting ? "Creating..." : "Create Account"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal isOpen={isDeleteModalOpen} onClose={() => setIsDeleteModalOpen(false)} title="Disable User Account">
        <div className="space-y-4">
          <div className="p-4 bg-red-50 rounded-lg border border-red-100 flex gap-3">
            <Trash2 className="h-5 w-5 text-medical-danger shrink-0" />
            <div>
              <p className="text-sm font-bold text-gray-900">Are you sure you want to disable this account?</p>
              <p className="text-xs text-gray-500 mt-1">
                Disabling <strong>{userToDelete?.name}</strong> will prevent them from logging into the system. This action can be reversed by an Admin.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button variant="outline" onClick={() => setIsDeleteModalOpen(false)}>Cancel</Button>
            <Button onClick={handleDelete} className="bg-medical-danger hover:bg-red-700 text-white">Disable Account</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

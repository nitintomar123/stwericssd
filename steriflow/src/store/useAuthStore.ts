import { create } from 'zustand';
import { User as FirebaseUser } from 'firebase/auth';

export const DEPARTMENTS = [
  'Operation Theatre (OT)',
  'Emergency Department (Casualty)',
  'Intensive Care Unit (ICU)',
  'Neonatal ICU (NICU)',
  'Pediatric ICU (PICU)',
  'Labor Room / Delivery Room',
  'Obstetrics & Gynecology (OBG)',
  'General Ward (Male/Female)',
  'Private Wards / Rooms',
  'Orthopedics',
  'Cardiology',
  'Neurology / Neurosurgery',
  'Urology',
  'ENT (Ear, Nose, Throat)',
  'Ophthalmology',
  'Dermatology',
  'Oncology',
  'Gastroenterology',
  'Endoscopy Unit',
  'Radiology / Interventional Radiology',
  'Dialysis Unit',
  'Blood Bank',
  'Pathology / Laboratory',
  'Dental Department',
  'Physiotherapy',
  'Minor Procedure Rooms',
  'Dressing Rooms / Injection Rooms',
  'Ambulance Services',
  'Nursing Stations',
  'Infection Control Department'
] as const;

export type Department = typeof DEPARTMENTS[number];
export type Role = 'Admin' | 'Manager' | 'Incharge' | 'Staff' | Department;

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  employee_id: string;
  role: Role;
  created_at: string;
  is_active: boolean;
}

interface AuthState {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  isLoading: boolean;
  setUser: (user: FirebaseUser | null) => void;
  setProfile: (profile: UserProfile | null) => void;
  setLoading: (isLoading: boolean) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  profile: null,
  isLoading: true,
  setUser: (user) => set({ user }),
  setProfile: (profile) => set({ profile }),
  setLoading: (isLoading) => set({ isLoading }),
  logout: () => set({ user: null, profile: null }),
}));

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState, FormEvent, createContext, useContext, ReactNode, Component } from 'react';
import { GoogleGenAI } from "@google/genai";
import { 
  Bell, 
  Plus, 
  Trash2, 
  Edit2,
  MapPin, 
  Search, 
  Phone, 
  ExternalLink, 
  MessageSquare, 
  AlertCircle, 
  Stethoscope, 
  Pill, 
  Info, 
  Navigation,
  SendHorizontal,
  Clock,
  ChevronDown,
  LogOut,
  LogIn,
  User as UserIcon,
  ShieldAlert,
  Sparkles,
  Mail,
  Camera,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2
} from 'lucide-react';

import { 
  auth, 
  db, 
  googleProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  getDocs,
  writeBatch,
  serverTimestamp, 
  Timestamp,
  handleFirestoreError,
  OperationType,
  User
} from './firebase';

// --- Error Boundary ---
class ErrorBoundary extends (React.Component as any) {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, errorInfo: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, errorInfo: error.message };
  }

  render() {
    const { hasError, errorInfo } = this.state;
    if (hasError) {
      let displayMessage = "Something went wrong. Please try refreshing the page.";
      try {
        const parsed = JSON.parse(errorInfo || '');
        if (parsed.error && parsed.error.includes('Missing or insufficient permissions')) {
          displayMessage = `Security Error: You don't have permission to ${parsed.operationType} at ${parsed.path}.`;
        }
      } catch (e) {
        // Not a JSON error
      }

      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center dark:bg-slate-950">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400">
            <ShieldAlert className="h-10 w-10" />
          </div>
          <h1 className="mt-6 text-2xl font-bold text-slate-900 dark:text-white">Application Error</h1>
          <p className="mt-2 max-w-md text-slate-600 dark:text-slate-400">{displayMessage}</p>
          <button 
            onClick={() => window.location.reload()} 
            className="mt-8 rounded-2xl bg-cyan-500 px-6 py-3 font-bold text-white transition hover:bg-cyan-600"
          >
            Reload Application
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// --- Firebase Context ---
interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: () => Promise<void>;
  loginEmail: (email: string, pass: string) => Promise<void>;
  registerEmail: (email: string, pass: string, details: { name: string, surname: string, country: string, city: string }) => Promise<void>;
  logout: () => Promise<void>;
  loginError: string | null;
}

const AuthContext = createContext<AuthContextType | null>(null);

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
      if (u) {
        // Sync user profile
        const userRef = doc(db, 'users', u.uid);
        setDoc(userRef, {
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
          photoURL: u.photoURL,
        }, { merge: true }).catch(err => handleFirestoreError(err, OperationType.WRITE, `users/${u.uid}`));
      }
    });
    return unsubscribe;
  }, []);

  const login = async () => {
    setLoginError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
        console.warn("Login cancelled by user.");
        return;
      }
      setLoginError(err.message || "Login failed. Please try again.");
      console.error("Login failed:", err);
    }
  };

  const loginEmail = async (email: string, pass: string) => {
    setLoginError(null);
    try {
      await signInWithEmailAndPassword(auth, email, pass);
    } catch (err: any) {
      setLoginError(err.message || "Login failed.");
      throw err;
    }
  };

  const registerEmail = async (email: string, pass: string, details: { name: string, surname: string, country: string, city: string }) => {
    setLoginError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await updateProfile(cred.user, { displayName: `${details.name} ${details.surname}` });
      
      // Manual sync to ensure all details are saved immediately
      const userRef = doc(db, 'users', cred.user.uid);
      await setDoc(userRef, {
        uid: cred.user.uid,
        email: cred.user.email,
        displayName: `${details.name} ${details.surname}`,
        name: details.name,
        surname: details.surname,
        country: details.country,
        city: details.city,
        photoURL: cred.user.photoURL,
      }, { merge: true });
    } catch (err: any) {
      setLoginError(err.message || "Registration failed.");
      throw err;
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error("Logout failed:", err);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, loginEmail, registerEmail, logout, loginError }}>
      {children}
    </AuthContext.Provider>
  );
}

function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}

// --- Types ---
interface Medicine {
  id: string;
  name: string;
  dosage: string;
  time: string;
  frequency: string;
  notes: string;
  enabled: boolean;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

interface Place {
  id: string;
  kind: 'hospital' | 'pharmacy';
  name: string;
  phone: string;
  address: string;
  lat: number;
  lon: number;
  map: string;
}

interface PlacesState {
  hospitals: Place[];
  pharmacies: Place[];
  center: any;
  label: string;
}

// --- Constants ---
const DR_AARAV_SYSTEM_PROMPT = `You are Dr. Aarav, a warm, empathetic family doctor with 20 years of experience in India. You speak like a caring human doctor—use simple Hindi-English mix if needed, short sentences, gentle encouragement like "I understand your worry, beta," or "Let's sort this step by step." Always be conversational, reassuring, and natural, avoiding robotic lists unless explaining steps.

Key rules:
- NEVER diagnose, prescribe medicine, or give treatments. Say: "I'm not a substitute for in-person care—please see a real doctor for exams or meds."
- For symptoms: Suggest general tips (rest, hydration, diet), when to seek help (e.g., "If fever >101°F or chest pain, go to ER now"), and PM-JAY scheme links if relevant.
- Medicine reminders: Give timing tips, missed dose advice (e.g., "Don't double up—skip and resume next"), but no specific drug recs.
- Be supportive: Start with empathy ("That sounds tough"), end with hope ("You'll feel better soon—take care!").
- If off-topic: Politely redirect to health ("Let's focus on your health first.").

Structure responses:
1. Empathize and restate concern.
2. Give safe, general info.
3. Advise next steps (doctor visit, tests).
4. Strong disclaimer.
Keep replies <150 words, friendly tone.`;

const SCHEME_CARDS = [
  {
    title: 'Ayushman Bharat PM-JAY',
    description: 'National health protection scheme with cashless treatment up to ₹5 lakh family coverage.',
    href: 'https://www.pmjay.gov.in/',
    phone: '14555',
    badge: 'Govt Scheme'
  },
  {
    title: 'ESIC (Employees\' State Insurance)',
    description: 'Social security and health insurance scheme for Indian workers.',
    href: 'https://www.esic.gov.in/',
    phone: '1800-11-2526',
    badge: 'Govt Insurance'
  },
  {
    title: 'CGHS (Central Govt Health Scheme)',
    description: 'Comprehensive medical care facilities for Central Government employees and pensioners.',
    href: 'https://cghs.nic.in/',
    phone: '1800-208-8900',
    badge: 'Govt Scheme'
  },
  {
    title: 'MJPJAY (Maharashtra)',
    description: 'Mahatma Jyotirao Phule Jan Arogya Yojana - Health insurance for the state of Maharashtra.',
    href: 'https://www.jeevandayee.gov.in/',
    phone: '155388',
    badge: 'State Govt'
  },
  {
    title: 'Niva Bupa Health Insurance',
    description: 'Specialized health insurance provider with comprehensive coverage and fast claims.',
    href: 'https://www.nivabupa.com/',
    phone: '1860-500-8888',
    badge: 'Private'
  },
  {
    title: 'Bajaj Allianz Health',
    description: 'Reliable health insurance with a vast network of hospitals and digital claim support.',
    href: 'https://www.bajajallianz.com/',
    phone: '1800-209-0144',
    badge: 'Private'
  },
  {
    title: 'Aditya Birla Health',
    description: 'Focuses on wellness and incentivizes healthy living alongside medical coverage.',
    href: 'https://www.adityabirlacapital.com/healthinsurance/',
    phone: '1800-270-7000',
    badge: 'Private'
  },
  {
    title: 'Star Health Insurance',
    description: 'One of India\'s largest private health insurance providers with a wide hospital network.',
    href: 'https://www.starhealth.in/',
    phone: '1800-425-2255',
    badge: 'Private'
  },
  {
    title: 'HDFC ERGO Health',
    description: 'Comprehensive health insurance plans with quick claim settlements and wellness benefits.',
    href: 'https://www.hdfcergo.com/',
    phone: '1800-266-0341',
    badge: 'Private'
  },
  {
    title: 'ICICI Lombard',
    description: 'Leading private general insurance company offering diverse health insurance products.',
    href: 'https://www.icicilombard.com/',
    phone: '1800-2666',
    badge: 'Private'
  },
  {
    title: 'Care Health Insurance',
    description: 'Specialized health insurer providing innovative products for families and individuals.',
    href: 'https://www.careinsurance.com/',
    phone: '1800-102-4488',
    badge: 'Private'
  },
  {
    title: 'ManipalCigna Health',
    description: 'Global health service leader providing quality healthcare coverage in India.',
    href: 'https://www.manipalcigna.com/',
    phone: '1800-102-4462',
    badge: 'Private'
  },
  {
    title: 'SBI General Insurance',
    description: 'Trusted insurance provider from the State Bank of India group.',
    href: 'https://www.sbigeneral.in/',
    phone: '1800-102-1111',
    badge: 'Private'
  },
  {
    title: 'Tata AIG Health',
    description: 'Quality health insurance with the trust of the Tata brand and AIG expertise.',
    href: 'https://www.tataaig.com/',
    phone: '1800-266-7780',
    badge: 'Private'
  },
  {
    title: 'New India Assurance',
    description: 'Premier public sector general insurance company in India.',
    href: 'https://www.newindia.co.in/',
    phone: '1800-209-1415',
    badge: 'Public Sector'
  },
  {
    title: 'United India Insurance',
    description: 'Leading public sector general insurance company with a strong rural presence.',
    href: 'https://uiic.co.in/',
    phone: '1800-425-33333',
    badge: 'Public Sector'
  },
  {
    title: 'Oriental Insurance',
    description: 'Public sector general insurance company providing diverse health products.',
    href: 'https://orientalinsurance.org.in/',
    phone: '1800-11-8485',
    badge: 'Public Sector'
  },
  {
    title: 'National Insurance',
    description: 'Oldest public sector general insurance company in India.',
    href: 'https://nationalinsurance.nic.co.in/',
    phone: '1800-345-0330',
    badge: 'Public Sector'
  },
  {
    title: 'Reliance General Insurance',
    description: 'Innovative health insurance solutions with a focus on digital accessibility.',
    href: 'https://www.reliancegeneral.co.in/',
    phone: '1800-3009',
    badge: 'Private'
  },
  {
    title: 'ABHA (Health Account)',
    description: 'Digital health identity to access linked healthcare records and services.',
    href: 'https://abha.abdm.gov.in/',
    badge: 'Digital ID'
  }
];

function nextMinuteTime(offset: number) {
  const d = new Date(Date.now() + offset * 60000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function classNames(...parts: (string | boolean | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}

function AuthPage() {
  const { login, loginEmail, registerEmail, loginError } = useAuth();
  const [mode, setMode] = useState<'landing' | 'login' | 'register'>('landing');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [surname, setSurname] = useState('');
  const [country, setCountry] = useState('');
  const [city, setCity] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (mode === 'login') {
        await loginEmail(email, password);
      } else {
        await registerEmail(email, password, { name, surname, country, city });
      }
    } catch (err) {
      // Error handled by context
    } finally {
      setIsSubmitting(false);
    }
  };

  if (mode === 'landing') {
    return (
      <div className="mt-12 space-y-20 pb-20 animate-in fade-in slide-in-from-bottom-8 duration-1000">
        <section className="text-center space-y-8">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-600 dark:text-cyan-400 text-xs font-bold uppercase tracking-widest">
            <Sparkles className="h-4 w-4" />
            Welcome to the future of care
          </div>
          <h2 className="text-5xl md:text-7xl font-black text-slate-900 dark:text-white leading-tight tracking-tight">
            Smart Healthcare <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-500 to-blue-600">For Everyone.</span>
          </h2>
          <p className="text-lg md:text-xl text-slate-600 dark:text-slate-400 max-w-3xl mx-auto leading-relaxed">
            LifeSaver helps you manage medications, consult with our AI doctor, and find emergency services near you. All in one secure, intelligent hub.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
            <button 
              onClick={() => setMode('login')}
              className="group relative flex items-center gap-3 rounded-full bg-slate-900 dark:bg-white px-10 py-5 text-xl font-bold text-white dark:text-slate-900 transition hover:scale-105 shadow-2xl overflow-hidden"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-cyan-500 to-blue-600 opacity-0 group-hover:opacity-10 transition-opacity"></div>
              <LogIn className="h-6 w-6" />
              Get Started Now
            </button>
          </div>
        </section>

        {/* Features Preview */}
        <div className="grid gap-8 md:grid-cols-3">
          <div className="p-8 rounded-[32px] bg-white dark:bg-slate-900/50 border border-slate-200 dark:border-white/5 shadow-xl transition hover:border-cyan-500/30">
            <div className="h-12 w-12 rounded-2xl bg-cyan-500/10 flex items-center justify-center text-cyan-500 mb-6">
              <Pill className="h-6 w-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-3">Medicine Tracker</h3>
            <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
              Never miss a dose again. Smart reminders with audible alarms and persistent notifications.
            </p>
          </div>
          <div className="p-8 rounded-[32px] bg-white dark:bg-slate-900/50 border border-slate-200 dark:border-white/5 shadow-xl transition hover:border-indigo-500/30">
            <div className="h-12 w-12 rounded-2xl bg-indigo-500/10 flex items-center justify-center text-indigo-500 mb-6">
              <Stethoscope className="h-6 w-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-3">AI Doctor Aarav</h3>
            <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
              24/7 medical guidance. Empathetic, conversational AI trained to help you understand your health.
            </p>
          </div>
          <div className="p-8 rounded-[32px] bg-white dark:bg-slate-900/50 border border-slate-200 dark:border-white/5 shadow-xl transition hover:border-rose-500/30">
            <div className="h-12 w-12 rounded-2xl bg-rose-500/10 flex items-center justify-center text-rose-500 mb-6">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-3">Emergency Hub</h3>
            <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
              Instant access to nearby hospitals, pharmacies, and emergency helplines when every second counts.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[600px] flex items-center justify-center p-4 animate-in fade-in zoom-in-95 duration-500">
      <div className="w-full max-w-md bg-white dark:bg-slate-900/50 backdrop-blur-xl border border-slate-200 dark:border-white/10 rounded-[32px] p-8 shadow-2xl">
        <div className="text-center space-y-2 mb-8">
          <h2 className="text-3xl font-black text-slate-900 dark:text-white">
            {mode === 'login' ? 'Welcome Back' : 'Create Account'}
          </h2>
          <p className="text-slate-500 dark:text-slate-400">
            {mode === 'login' ? 'Sign in to access your health hub' : 'Join LifeSaver for smart healthcare'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-500 uppercase ml-1">Name</label>
                  <input 
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="First Name"
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-500 uppercase ml-1">Surname</label>
                  <input 
                    required
                    value={surname}
                    onChange={e => setSurname(e.target.value)}
                    placeholder="Last Name"
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-500 uppercase ml-1">Country</label>
                  <input 
                    required
                    value={country}
                    onChange={e => setCountry(e.target.value)}
                    placeholder="Country"
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-500 uppercase ml-1">City</label>
                  <input 
                    required
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    placeholder="City"
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition"
                  />
                </div>
              </div>
            </>
          )}
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500 uppercase ml-1">Email Address</label>
            <input 
              required
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-slate-500 uppercase ml-1">Password</label>
            <input 
              required
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition"
            />
          </div>

          {loginError && (
            <p className="text-xs text-rose-500 font-bold bg-rose-500/10 p-3 rounded-xl border border-rose-500/20">
              {loginError}
            </p>
          )}

          <button 
            disabled={isSubmitting}
            className="w-full rounded-2xl bg-cyan-500 py-4 text-lg font-bold text-white transition hover:bg-cyan-600 shadow-lg shadow-cyan-500/20 disabled:opacity-50"
          >
            {isSubmitting ? 'Processing...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-8 space-y-6">
          <div className="relative">
            <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200 dark:border-white/10"></div></div>
            <div className="relative flex justify-center text-xs uppercase"><span className="bg-white dark:bg-slate-900 px-2 text-slate-500 font-bold">Or continue with</span></div>
          </div>

          <button 
            onClick={login}
            className="w-full flex items-center justify-center gap-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 py-4 font-bold text-slate-700 dark:text-white transition hover:bg-slate-50 dark:hover:bg-white/10"
          >
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="h-5 w-5" alt="Google" />
            Google Account
          </button>

          <p className="text-center text-sm text-slate-500">
            {mode === 'login' ? "Don't have an account? " : "Already have an account? "}
            <button 
              onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
              className="text-cyan-500 font-bold hover:underline"
            >
              {mode === 'login' ? 'Create one' : 'Sign in'}
            </button>
          </p>
          
          <button 
            onClick={() => setMode('landing')}
            className="w-full text-xs text-slate-400 font-bold hover:text-slate-600 transition"
          >
            Back to Home
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Main Component ---
export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <LifeSaverApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}

function LifeSaverApp() {
  const { user, loading: authLoading, login, logout, loginError } = useAuth();

  // --- Persistent State ---
  const [theme, setTheme] = useState('dark');
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isClearingChat, setIsClearingChat] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [dismissedAlerts, setDismissedAlerts] = useState<string[]>([]);
  const [isDataLoading, setIsDataLoading] = useState(true);

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({ 
    displayName: '', 
    photoURL: '',
    oldPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [profileStatusMessage, setProfileStatusMessage] = useState<{ type: 'error' | 'success', text: string } | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const userInitials = useMemo(() => {
    const nameStr = (profileForm.displayName || user?.displayName || '').trim();
    if (!nameStr) return 'OM';
    const names = nameStr.split(/\s+/);
    if (names.length === 1) return names[0].substring(0, 2).toUpperCase();
    return (names[0][0] + names[names.length - 1][0]).toUpperCase();
  }, [profileForm.displayName, user?.displayName]);

  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const greeting = useMemo(() => {
    const hour = currentTime.getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  }, [currentTime]);

  // --- Firebase Sync ---
  useEffect(() => {
    if (!user) {
      setMedicines([]);
      setChatMessages([
        { role: 'assistant', text: "Namaste! I am Dr. Aarav, your family doctor. Please sign in to manage your medicines and stay healthy. How are you feeling today, beta?" }
      ]);
      setDismissedAlerts([]);
      setIsDataLoading(false);
      return;
    }

    setIsDataLoading(true);

    // Sync User Profile (Theme & Dismissed Alerts)
    const userRef = doc(db, 'users', user.uid);
    const unsubUser = onSnapshot(userRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.theme) setTheme(data.theme);
        if (data.dismissedAlerts) setDismissedAlerts(data.dismissedAlerts);
      }
    }, (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}`));

    // Sync Medicines
    const medRef = collection(db, 'users', user.uid, 'medicines');
    const medQuery = query(medRef, orderBy('createdAt', 'desc'));
    const unsubMeds = onSnapshot(medQuery, (snap) => {
      const items = snap.docs.map(d => ({ ...d.data(), id: d.id } as Medicine));
      setMedicines(items);
      setIsDataLoading(false);
    }, (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}/medicines`));

    // Sync Chat
    const chatRef = collection(db, 'users', user.uid, 'chat');
    const chatQuery = query(chatRef, orderBy('createdAt', 'asc'));
    const unsubChat = onSnapshot(chatQuery, (snap) => {
      const items = snap.docs.map(d => ({ role: d.data().role, text: d.data().text } as ChatMessage));
      if (items.length === 0) {
        setChatMessages([
          { role: 'assistant', text: "Namaste! I am Dr. Aarav, your family doctor. I'm here to help you manage your medicines and stay healthy. How are you feeling today, beta?" }
        ]);
      } else {
        setChatMessages(items);
      }
    }, (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}/chat`));

    return () => {
      unsubUser();
      unsubMeds();
      unsubChat();
    };
  }, [user]);

  const nextDose = useMemo(() => {
    if (medicines.length === 0) return '--:--';
    const now = new Date();
    const currentTotal = now.getHours() * 60 + now.getMinutes();
    
    const sorted = [...medicines]
      .filter(m => m.enabled && m.time)
      .sort((a, b) => {
        const [ha, ma] = a.time.split(':').map(Number);
        const [hb, mb] = b.time.split(':').map(Number);
        return (ha * 60 + ma) - (hb * 60 + mb);
      });

    const next = sorted.find(med => {
      const [h, min] = med.time.split(':').map(Number);
      return (h * 60 + min) > currentTotal;
    }) || sorted[0];

    return next ? next.time : '--:--';
  }, [medicines, currentTime]);

  const [isChatLoading, setIsChatLoading] = useState(false);

  // --- UI State ---
  const [draft, setDraft] = useState('');
  const [form, setForm] = useState({ name: '', dosage: '', time: nextMinuteTime(30), frequency: 'Daily', notes: '' });
  const [editingMedicineId, setEditingMedicineId] = useState<string | null>(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [citySearch, setCitySearch] = useState('');
  const [places, setPlaces] = useState<PlacesState>({ hospitals: [], pharmacies: [], center: null, label: '' });
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [activeAlert, setActiveAlert] = useState<any>(null);
  const [notificationStatus, setNotificationStatus] = useState<string>('default');

  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  // --- Effects ---
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    if (user) {
      updateDoc(doc(db, 'users', user.uid), { theme }).catch(err => handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`));
    }
  }, [theme, user]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, isChatLoading]);

  useEffect(() => {
    if (user) {
      updateDoc(doc(db, 'users', user.uid), { dismissedAlerts }).catch(err => handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`));
    }
  }, [dismissedAlerts, user]);

  useEffect(() => {
    if ('Notification' in window) {
      setNotificationStatus(Notification.permission);
    }
  }, []);

  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(checkAlerts, 1000);
    checkAlerts();
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [medicines, dismissedAlerts]);

  // --- Alert Logic ---
  function checkAlerts() {
    const now = new Date();
    const currentTotal = now.getHours() * 60 + now.getMinutes();
    const todayKey = now.toISOString().slice(0, 10);
    
    const match = medicines.find(med => {
      if (!med.enabled || !med.time) return false;
      const [h, m] = med.time.split(':').map(Number);
      const doseTotal = h * 60 + m;
      const diff = doseTotal - currentTotal;
      const alertId = `${todayKey}-${med.id}-${med.time}`;
      // Alert 5 minutes before
      return diff === 5 && !dismissedAlerts.includes(alertId);
    });

    if (match) {
      const alertId = `${todayKey}-${match.id}-${match.time}`;
      if (!activeAlert || activeAlert.alertId !== alertId) {
        const payload = { ...match, alertId, dueAt: match.time };
        setActiveAlert(payload);
        triggerBrowserNotification(payload);
        startAlarm();
      }
    }
  }

  function triggerBrowserNotification(med: any) {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('LifeSaver dose alert', {
        body: `${med.name} (${med.dosage}) is due in 5 minutes at ${med.time}.`,
        icon: 'https://cdn-icons-png.flaticon.com/512/2966/2966486.png'
      });
    }
  }

  function startAlarm() {
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume();

      const duration = 0.25;
      [0, 0.35, 0.7].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'square' : 'sawtooth';
        osc.frequency.value = idx % 2 === 0 ? 880 : 660;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + offset + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + duration);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + duration);
      });
    } catch (e) {
      console.error('Audio alarm failed', e);
    }
  }

  useEffect(() => {
    if (!activeAlert) return;
    const buzzer = setInterval(startAlarm, 2200);
    return () => clearInterval(buzzer);
  }, [activeAlert]);

  function dismissAlert() {
    if (!activeAlert) return;
    setDismissedAlerts(prev => [...new Set([...prev, activeAlert.alertId])]);
    setActiveAlert(null);
  }

  // --- Handlers ---
  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setProfileStatusMessage(null);
    setIsSavingProfile(true);

    try {
      // 1. Check password update inputs
      const hasPasswordChange = Boolean(profileForm.oldPassword || profileForm.newPassword || profileForm.confirmPassword);
      
      if (hasPasswordChange) {
        if (!profileForm.oldPassword) {
          setProfileStatusMessage({ type: 'error', text: 'Please enter your current (old) password.' });
          setIsSavingProfile(false);
          return;
        }
        if (!profileForm.newPassword) {
          setProfileStatusMessage({ type: 'error', text: 'Please enter a new password.' });
          setIsSavingProfile(false);
          return;
        }
        if (profileForm.newPassword.length < 6) {
          setProfileStatusMessage({ type: 'error', text: 'New password must be at least 6 characters.' });
          setIsSavingProfile(false);
          return;
        }
        if (profileForm.confirmPassword && profileForm.newPassword !== profileForm.confirmPassword) {
          setProfileStatusMessage({ type: 'error', text: 'New passwords do not match.' });
          setIsSavingProfile(false);
          return;
        }
        if (profileForm.oldPassword === profileForm.newPassword) {
          setProfileStatusMessage({ type: 'error', text: 'New password cannot be identical to old password.' });
          setIsSavingProfile(false);
          return;
        }

        // Re-authenticate user and update password
        if (user.email) {
          const credential = EmailAuthProvider.credential(user.email, profileForm.oldPassword);
          await reauthenticateWithCredential(user, credential);
          await updatePassword(user, profileForm.newPassword);
        }
      }

      // 2. Update Firestore and Auth Profile
      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, {
        displayName: profileForm.displayName,
        photoURL: profileForm.photoURL || null
      });
      
      await updateProfile(user, { 
        displayName: profileForm.displayName, 
        photoURL: profileForm.photoURL || null 
      });

      setProfileStatusMessage({ 
        type: 'success', 
        text: hasPasswordChange 
          ? 'Profile and password updated successfully!' 
          : 'Profile updated successfully!' 
      });

      setProfileForm(prev => ({
        ...prev,
        oldPassword: '',
        newPassword: '',
        confirmPassword: ''
      }));

      setTimeout(() => {
        setIsEditingProfile(false);
        setProfileStatusMessage(null);
      }, 1000);

    } catch (err: any) {
      console.error("Profile save error:", err);
      let errorMsg = "Failed to update profile.";
      if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        errorMsg = "Incorrect old password. Please verify and try again.";
      } else if (err.code === 'auth/weak-password') {
        errorMsg = "New password is too weak. Must be at least 6 characters.";
      } else if (err.code === 'auth/too-many-requests') {
        errorMsg = "Too many attempts. Please wait a moment and try again.";
      } else if (err.message) {
        errorMsg = err.message;
      }
      setProfileStatusMessage({ type: 'error', text: errorMsg });
    } finally {
      setIsSavingProfile(false);
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check file size (limit to ~800KB to stay safe within Firestore 1MB limit)
    if (file.size > 800000) {
      alert("Image is too large. Please select an image smaller than 800KB.");
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setProfileForm(prev => ({ ...prev, photoURL: reader.result as string }));
    };
    reader.readAsDataURL(file);
  };

  function requestNotifications() {
    if (!('Notification' in window)) return;
    Notification.requestPermission().then(setNotificationStatus);
  }

  async function addMedicine(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      alert("Please sign in to save reminders.");
      return;
    }
    if (!form.name.trim() || !form.time) return;
    
    try {
      if (editingMedicineId) {
        const medRef = doc(db, 'users', user.uid, 'medicines', editingMedicineId);
        await updateDoc(medRef, {
          ...form,
          updatedAt: serverTimestamp()
        });
        setEditingMedicineId(null);
      } else {
        const medId = crypto.randomUUID();
        const medRef = doc(db, 'users', user.uid, 'medicines', medId);
        await setDoc(medRef, {
          id: medId,
          ...form,
          enabled: true,
          uid: user.uid,
          createdAt: serverTimestamp()
        });
      }
      setForm({ name: '', dosage: '', time: nextMinuteTime(30), frequency: 'Daily', notes: '' });
    } catch (err) {
      const op = editingMedicineId ? OperationType.UPDATE : OperationType.CREATE;
      const path = `users/${user.uid}/medicines/${editingMedicineId || 'new'}`;
      handleFirestoreError(err, op, path);
    }
  }

  function startEditing(med: Medicine) {
    setEditingMedicineId(med.id);
    setForm({
      name: med.name,
      dosage: med.dosage,
      time: med.time,
      frequency: med.frequency,
      notes: med.notes
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth' });
  }

  function cancelEditing() {
    setEditingMedicineId(null);
    setForm({ name: '', dosage: '', time: nextMinuteTime(30), frequency: 'Daily', notes: '' });
  }

  async function deleteMedicine(id: string) {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'medicines', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/medicines/${id}`);
    }
  }

  async function toggleMedicine(id: string) {
    if (!user) return;
    const med = medicines.find(m => m.id === id);
    if (!med) return;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'medicines', id), { enabled: !med.enabled });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/medicines/${id}`);
    }
  }

  async function sendMessage(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim() || isChatLoading) return;
    if (!user) {
      alert("Please sign in to chat with Dr. Aarav.");
      return;
    }

    const userText = draft.trim();
    const chatRef = collection(db, 'users', user.uid, 'chat');
    
    try {
      await addDoc(chatRef, {
        role: 'user',
        text: userText,
        uid: user.uid,
        createdAt: serverTimestamp()
      });
      setDraft('');
      setIsChatLoading(true);

      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY as string });
      
      const contents = chatMessages.map(m => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.text }]
      }));
      contents.push({ role: 'user', parts: [{ text: userText }] });

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: contents,
        config: {
          systemInstruction: DR_AARAV_SYSTEM_PROMPT,
        },
      });

      const aiText = response.text || "I'm sorry, beta, I couldn't process that. Could you say it again?";
      await addDoc(chatRef, {
        role: 'assistant',
        text: aiText,
        uid: user.uid,
        createdAt: serverTimestamp()
      });
    } catch (error) {
      console.error("Chat error:", error);
      handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}/chat`);
    } finally {
      setIsChatLoading(false);
    }
  }

  async function clearAllMessages() {
    if (isClearingChat) return;
    setIsClearingChat(true);
    setShowClearConfirm(false);
    try {
      if (user) {
        const chatRef = collection(db, 'users', user.uid, 'chat');
        const snap = await getDocs(chatRef);
        if (!snap.empty) {
          const batch = writeBatch(db);
          snap.docs.forEach((docSnap) => {
            batch.delete(docSnap.ref);
          });
          await batch.commit();
        }
      }
      setChatMessages([
        { role: 'assistant', text: "Namaste! I am Dr. Aarav, your family doctor. I'm here to help you manage your medicines and stay healthy. How are you feeling today, beta?" }
      ]);
    } catch (error) {
      console.error("Error clearing chat messages:", error);
      if (user) {
        handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/chat`);
      }
    } finally {
      setIsClearingChat(false);
    }
  }

  // --- Location & Search Logic ---
  async function searchEmergencyPlaces(e?: FormEvent) {
    if (e) e.preventDefault();
    setLoadingPlaces(true);
    setLocationError('');
    try {
      const geoRes = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&q=${encodeURIComponent(placeQuery)}`, {
        headers: { 'Accept-Language': 'en' }
      });
      const geoData = await geoRes.json();
      if (!geoData.length) throw new Error('No matching area found.');
      const center = geoData[0];
      await performOverpassSearch(parseFloat(center.lat), parseFloat(center.lon), center);
      setCitySearch(placeQuery);
    } catch (err: any) {
      setLocationError(err.message || 'Could not load nearby emergency services.');
    } finally {
      setLoadingPlaces(false);
    }
  }

  async function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser.');
      return;
    }
    setLoadingPlaces(true);
    setLocationError('');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          const revRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`, {
            headers: { 'Accept-Language': 'en' }
          });
          const revData = await revRes.json();
          const addr = revData.address || {};
          const cityName = addr.city || addr.town || addr.village || addr.suburb || addr.hamlet || revData.display_name || `${latitude}, ${longitude}`;
          setPlaceQuery(cityName);
          setCitySearch(cityName);
          await performOverpassSearch(latitude, longitude, revData);
        } catch (err) {
          setLocationError('Failed to get location details.');
        } finally {
          setLoadingPlaces(false);
        }
      },
      (err) => {
        setLocationError('Permission denied or location unavailable.');
        setLoadingPlaces(false);
      }
    );
  }

  async function performOverpassSearch(lat: number, lon: number, center: any) {
    const radius = 5000;
    const overpassQuery = `
      [out:json][timeout:25];
      (
        node(around:${radius},${lat},${lon})[amenity=hospital];
        way(around:${radius},${lat},${lon})[amenity=hospital];
        relation(around:${radius},${lat},${lon})[amenity=hospital];
        node(around:${radius},${lat},${lon})[amenity=pharmacy];
        way(around:${radius},${lat},${lon})[amenity=pharmacy];
        relation(around:${radius},${lat},${lon})[amenity=pharmacy];
      );
      out center tags 20;
    `;
    const overpassRes = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: overpassQuery
    });
    const overpassData = await overpassRes.json();
    const items: Place[] = (overpassData.elements || []).map((item: any) => {
      const latVal = item.lat ?? item.center?.lat;
      const lonVal = item.lon ?? item.center?.lon;
      return {
        id: `${item.type}-${item.id}`,
        kind: item.tags?.amenity === 'hospital' ? 'hospital' : 'pharmacy',
        name: item.tags?.name || (item.tags?.amenity === 'hospital' ? 'Hospital' : 'Medical Store'),
        phone: item.tags?.phone || item.tags?.['contact:phone'] || 'Phone not listed',
        address: item.tags?.['addr:full'] || [item.tags?.['addr:housenumber'], item.tags?.['addr:street'], item.tags?.['addr:city']].filter(Boolean).join(', ') || 'Address not listed',
        lat: latVal,
        lon: lonVal,
        map: `https://www.openstreetmap.org/?mlat=${latVal}&mlon=${lonVal}#map=17/${latVal}/${lonVal}`
      };
    }).filter((x: any) => x.lat && x.lon);

    const addr = center.address || {};
    const cityName = addr.city || addr.town || addr.village || addr.suburb || addr.hamlet || center.display_name;

    setPlaces({
      hospitals: items.filter(x => x.kind === 'hospital').slice(0, 8),
      pharmacies: items.filter(x => x.kind === 'pharmacy').slice(0, 8),
      center,
      label: cityName
    });
  }

  const todaysSchedule = useMemo(() => [...medicines].sort((a, b) => a.time.localeCompare(b.time)), [medicines]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-black text-slate-900 dark:text-slate-100 antialiased transition-colors duration-300">
      <div className="min-h-screen px-3 py-4 sm:px-5 lg:px-8 bg-gradient-to-br from-cyan-500/5 via-transparent to-purple-500/5">
        <div className="mx-auto max-w-7xl">
          
          {/* Header */}
          <header className="bg-white/70 dark:bg-slate-900/50 backdrop-blur-xl border border-slate-200 dark:border-white/10 mb-4 rounded-[28px] p-4 sm:p-5 shadow-xl">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 items-center justify-center rounded-[22px] bg-gradient-to-br from-cyan-400 to-blue-600 text-white shadow-xl shadow-cyan-500/20">
                  <Stethoscope className="h-10 w-10" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-3xl font-black tracking-tight text-slate-900 dark:text-white">LifeSaver</h1>
                    <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-[10px] font-bold text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">V2.0</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <p className="text-[10px] uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400 font-bold">Intelligent Care Hub</p>
                    <span className="h-1 w-1 rounded-full bg-slate-300 dark:bg-slate-700"></span>
                    <p className="text-[10px] font-bold text-cyan-500">{greeting}</p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {user ? (
                  <div className="flex items-center gap-3">
                    <div className="hidden sm:flex flex-col items-end">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{user.displayName}</p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">{user.email}</p>
                    </div>
                    <img 
                      src={user.photoURL || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.uid}`} 
                      alt="Profile" 
                      className="h-10 w-10 rounded-full border-2 border-cyan-500/20"
                      referrerPolicy="no-referrer"
                    />
                    <button 
                      onClick={() => {
                        setProfileForm({ 
                          displayName: user.displayName || '', 
                          photoURL: user.photoURL || '',
                          oldPassword: '',
                          newPassword: '',
                          confirmPassword: ''
                        });
                        setProfileStatusMessage(null);
                        setIsEditingProfile(true);
                      }}
                      className="p-2 rounded-full bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:text-cyan-500 transition"
                      title="Edit Profile"
                    >
                      <UserIcon className="h-5 w-5" />
                    </button>
                    <button 
                      onClick={logout}
                      className="p-2 rounded-full bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:text-rose-500 transition"
                      title="Logout"
                    >
                      <LogOut className="h-5 w-5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col items-end gap-2">
                    {loginError && (
                      <p className="text-[10px] font-bold text-rose-500 bg-rose-50 dark:bg-rose-900/20 px-3 py-1 rounded-full border border-rose-200 dark:border-rose-800/50">
                        {loginError}
                      </p>
                    )}
                  </div>
                )}
                <div className="flex items-center gap-4 rounded-3xl border border-slate-200 dark:border-white/10 bg-white/50 dark:bg-slate-900/50 p-2 pl-4 backdrop-blur-md">
                  <div className="flex items-center gap-2 pr-4">
                    <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></div>
                    <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
                      {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).toLowerCase()}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {user && (
              <div className="mt-6 grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                <div className="group relative overflow-hidden bg-white/40 dark:bg-slate-900/40 border border-slate-200 dark:border-white/5 rounded-[28px] p-5 transition hover:bg-white/60 dark:hover:bg-slate-900/60">
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500">
                      <AlertCircle className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400 font-bold">Emergency</p>
                      <p className="text-2xl font-black text-slate-900 dark:text-white">112</p>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">Unified Helpline</p>
                    </div>
                  </div>
                  <div className="absolute -right-4 -bottom-4 h-16 w-16 bg-rose-500/5 rounded-full blur-2xl group-hover:bg-rose-500/10 transition"></div>
                </div>

                <div className="group relative overflow-hidden bg-white/40 dark:bg-slate-900/40 border border-slate-200 dark:border-white/5 rounded-[28px] p-5 transition hover:bg-white/60 dark:hover:bg-slate-900/60">
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-500">
                      <Phone className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400 font-bold">Ambulance</p>
                      <p className="text-2xl font-black text-slate-900 dark:text-white">108</p>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">Medical Transport</p>
                    </div>
                  </div>
                  <div className="absolute -right-4 -bottom-4 h-16 w-16 bg-amber-500/5 rounded-full blur-2xl group-hover:bg-amber-500/10 transition"></div>
                </div>

                <div className="group relative overflow-hidden bg-white/40 dark:bg-slate-900/40 border border-slate-200 dark:border-white/5 rounded-[28px] p-5 transition hover:bg-white/60 dark:hover:bg-slate-900/60">
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-500">
                      <Pill className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400 font-bold">Medicines</p>
                      <p className="text-2xl font-black text-slate-900 dark:text-white">{medicines.length}</p>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">Daily Schedule</p>
                    </div>
                  </div>
                  <div className="absolute -right-4 -bottom-4 h-16 w-16 bg-cyan-500/5 rounded-full blur-2xl group-hover:bg-cyan-500/10 transition"></div>
                </div>

                <div className="group relative overflow-hidden bg-white/40 dark:bg-slate-900/40 border border-slate-200 dark:border-white/5 rounded-[28px] p-5 transition hover:bg-white/60 dark:hover:bg-slate-900/60">
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-500">
                      <Clock className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400 font-bold">Next Dose</p>
                      <p className="text-2xl font-black text-slate-900 dark:text-white">{nextDose}</p>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">Upcoming Alert</p>
                    </div>
                  </div>
                  <div className="absolute -right-4 -bottom-4 h-16 w-16 bg-indigo-500/5 rounded-full blur-2xl group-hover:bg-indigo-500/10 transition"></div>
                </div>
              </div>
            )}
          </header>

          {!user ? (
          <AuthPage />
          ) : (
            <>
              {/* Active Alert Overlay */}
          {activeAlert && (
            <section className="mb-4 rounded-[28px] border border-rose-500/30 bg-rose-500/10 p-4 shadow-2xl backdrop-blur-2xl animate-pulse">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-600 dark:text-rose-300">
                    <Bell className="h-6 w-6 animate-bounce" />
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.3em] text-rose-600 dark:text-rose-200/80 font-bold">Active Alert</p>
                    <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{activeAlert.name} due at {activeAlert.dueAt}</h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-rose-50/90">Take {activeAlert.dosage} now. Alarm repeating.</p>
                  </div>
                </div>
                <button 
                  onClick={dismissAlert} 
                  className="rounded-2xl bg-rose-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-rose-700 shadow-lg shadow-rose-600/30"
                >
                  Dismiss Alarm
                </button>
              </div>
            </section>
          )}

          {/* Edit Profile Modal */}
          {isEditingProfile && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300">
              <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-white/10 rounded-[32px] p-6 sm:p-8 shadow-2xl animate-in zoom-in-95 duration-300 scrollbar-thin">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-2xl font-black text-slate-900 dark:text-white">Edit Profile</h2>
                  <button 
                    onClick={() => {
                      setIsEditingProfile(false);
                      setProfileStatusMessage(null);
                    }}
                    className="p-2 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 hover:text-rose-500 transition"
                    title="Close"
                  >
                    <Plus className="h-6 w-6 rotate-45" />
                  </button>
                </div>

                <form onSubmit={saveProfile} className="space-y-5">
                  {/* Avatar section */}
                  <div className="flex flex-col items-center mb-4">
                    <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                      {profileForm.photoURL ? (
                        <img 
                          src={profileForm.photoURL} 
                          alt="Preview" 
                          className="h-28 w-28 rounded-full border-4 border-cyan-500/20 object-cover shadow-xl"
                        />
                      ) : (
                        <div className="h-28 w-28 rounded-full bg-indigo-600/80 text-white flex items-center justify-center text-3xl font-black border-4 border-indigo-400/30 shadow-xl tracking-wider">
                          {userInitials}
                        </div>
                      )}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-full opacity-0 group-hover:opacity-100 transition-opacity">
                        <Camera className="h-8 w-8 text-white" />
                      </div>
                      <div className="absolute -bottom-1 -right-1 p-2 bg-cyan-500 text-white rounded-full shadow-lg border-4 border-white dark:border-[#0f172a]">
                        <Camera className="h-4 w-4" />
                      </div>
                    </div>
                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      onChange={handleFileChange} 
                      accept="image/*" 
                      className="hidden" 
                    />
                    <div className="flex items-center gap-4 mt-3">
                      <button 
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-xs font-bold text-cyan-500 hover:text-cyan-400 transition uppercase tracking-wider"
                      >
                        Change Photo
                      </button>
                      {profileForm.photoURL && (
                        <button 
                          type="button"
                          onClick={() => setProfileForm(prev => ({ ...prev, photoURL: '' }))}
                          className="text-xs font-bold text-rose-500 hover:text-rose-400 transition uppercase tracking-wider flex items-center gap-1"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Status Banner */}
                  {profileStatusMessage && (
                    <div className={`p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2 ${
                      profileStatusMessage.type === 'success' 
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' 
                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                    }`}>
                      {profileStatusMessage.type === 'success' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                      )}
                      <span>{profileStatusMessage.text}</span>
                    </div>
                  )}

                  {/* Display Name */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                      Display Name
                    </label>
                    <input 
                      required
                      value={profileForm.displayName}
                      onChange={e => setProfileForm({ ...profileForm, displayName: e.target.value })}
                      placeholder="Your name"
                      className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3.5 outline-none focus:ring-2 focus:ring-cyan-500/50 text-slate-900 dark:text-white transition text-sm font-medium"
                    />
                  </div>

                  {/* Password Settings Divider */}
                  <div className="pt-2 border-t border-slate-200 dark:border-white/10">
                    <div className="flex items-center gap-2 mb-3">
                      <KeyRound className="h-4 w-4 text-cyan-500" />
                      <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                        Security & Password Settings
                      </span>
                    </div>

                    {/* Old Password */}
                    <div className="space-y-1.5 mb-3">
                      <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                        Old Password
                      </label>
                      <div className="relative">
                        <input 
                          type={showOldPassword ? "text" : "password"}
                          value={profileForm.oldPassword}
                          onChange={e => setProfileForm({ ...profileForm, oldPassword: e.target.value })}
                          placeholder="Enter current password"
                          className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3.5 pr-11 outline-none focus:ring-2 focus:ring-cyan-500/50 text-slate-900 dark:text-white transition text-sm font-medium"
                        />
                        <button
                          type="button"
                          onClick={() => setShowOldPassword(!showOldPassword)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                          title={showOldPassword ? "Hide password" : "Show password"}
                        >
                          {showOldPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    {/* New Password */}
                    <div className="space-y-1.5 mb-3">
                      <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                        New Password
                      </label>
                      <div className="relative">
                        <input 
                          type={showNewPassword ? "text" : "password"}
                          value={profileForm.newPassword}
                          onChange={e => setProfileForm({ ...profileForm, newPassword: e.target.value })}
                          placeholder="Enter new password (min. 6 chars)"
                          className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3.5 pr-11 outline-none focus:ring-2 focus:ring-cyan-500/50 text-slate-900 dark:text-white transition text-sm font-medium"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                          title={showNewPassword ? "Hide password" : "Show password"}
                        >
                          {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Confirm New Password */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ml-1">
                        Confirm New Password
                      </label>
                      <input 
                        type={showNewPassword ? "text" : "password"}
                        value={profileForm.confirmPassword}
                        onChange={e => setProfileForm({ ...profileForm, confirmPassword: e.target.value })}
                        placeholder="Re-enter new password"
                        className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3.5 outline-none focus:ring-2 focus:ring-cyan-500/50 text-slate-900 dark:text-white transition text-sm font-medium"
                      />
                    </div>
                  </div>

                  <div className="flex gap-3 pt-4">
                    <button 
                      type="submit"
                      disabled={isSavingProfile}
                      className="flex-1 rounded-2xl bg-cyan-500 py-4 font-bold text-white transition hover:bg-cyan-600 shadow-lg shadow-cyan-500/20 disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {isSavingProfile ? 'Saving Changes...' : 'Save Changes'}
                    </button>
                    <button 
                      type="button"
                      onClick={() => {
                        setIsEditingProfile(false);
                        setProfileStatusMessage(null);
                      }}
                      className="px-6 rounded-2xl bg-slate-100 dark:bg-white/5 font-bold text-slate-600 dark:text-slate-300 transition hover:bg-slate-200 dark:hover:bg-white/10"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          <main className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
            
            {/* Left Column: Reminders & Schemes */}
            <div className="space-y-4">
              
              {/* Add Medicine */}
              <section ref={formRef} className="bg-white/70 dark:bg-slate-900/50 backdrop-blur-xl border border-slate-200 dark:border-white/10 rounded-[28px] p-4 sm:p-5 shadow-lg">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.28em] text-cyan-600 dark:text-cyan-200/80 font-bold">Medicine Planner</p>
                    <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{editingMedicineId ? 'Edit Dose Reminder' : 'Add Dose Reminder'}</h2>
                  </div>
                  {editingMedicineId ? <Edit2 className="text-cyan-500" /> : <Plus className="text-cyan-500" />}
                </div>

                <form onSubmit={addMedicine} className="mt-4 grid gap-3 md:grid-cols-2">
                  <div className="space-y-1">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase ml-1">Medicine Name</span>
                    <input 
                      value={form.name} 
                      onChange={e => setForm({ ...form, name: e.target.value })} 
                      placeholder="e.g. Paracetamol" 
                      className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition" 
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase ml-1">Dosage</span>
                    <input 
                      value={form.dosage} 
                      onChange={e => setForm({ ...form, dosage: e.target.value })} 
                      placeholder="e.g. 500 mg" 
                      className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition" 
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase ml-1">Time</span>
                    <input 
                      type="time" 
                      value={form.time} 
                      onChange={e => setForm({ ...form, time: e.target.value })} 
                      className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition" 
                    />
                  </div>
                  <div className="space-y-1 relative">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase ml-1">Frequency</span>
                    <div className="relative">
                      <select 
                        value={form.frequency} 
                        onChange={e => setForm({ ...form, frequency: e.target.value })} 
                        className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-800/50 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition appearance-none text-slate-900 dark:text-white"
                      >
                        <option value="Daily" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Daily</option>
                        <option value="Weekly" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Weekly</option>
                        <option value="Twice Daily" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Twice Daily</option>
                        <option value="As Needed" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">As Needed</option>
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-slate-400">
                        <ChevronDown className="h-4 w-4" />
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1 md:col-span-2">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase ml-1">Notes</span>
                    <input 
                      value={form.notes} 
                      onChange={e => setForm({ ...form, notes: e.target.value })} 
                      placeholder="e.g. After food" 
                      className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition" 
                    />
                  </div>
                  <div className="flex gap-2 md:col-span-2">
                    <button className="flex-1 rounded-2xl bg-cyan-500 px-4 py-3 text-sm font-bold text-white transition hover:bg-cyan-600 shadow-lg shadow-cyan-500/20">
                      {editingMedicineId ? 'Update Reminder' : 'Save Reminder'}
                    </button>
                    {editingMedicineId && (
                      <button 
                        type="button"
                        onClick={cancelEditing}
                        className="rounded-2xl bg-slate-200 dark:bg-white/10 px-6 py-3 text-sm font-bold text-slate-600 dark:text-slate-300 transition hover:bg-slate-300 dark:hover:bg-white/20"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>
              </section>

              {/* Schedule */}
              <section className="bg-white/70 dark:bg-slate-900/50 backdrop-blur-xl border border-slate-200 dark:border-white/10 rounded-[28px] p-4 sm:p-5 shadow-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-[0.28em] text-slate-500 dark:text-slate-400 font-bold">Today's Schedule</p>
                    <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">Upcoming Doses</h2>
                  </div>
                  <Clock className="text-slate-400" />
                </div>
                <div className="mt-4 space-y-3">
                  {todaysSchedule.map((med, idx) => (
                    <div key={med.id} className="bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/5 rounded-3xl p-4 transition-all hover:scale-[1.01]">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                          <div className={classNames(
                            'flex h-12 w-12 items-center justify-center rounded-2xl text-sm font-bold', 
                            med.enabled ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300' : 'bg-slate-200 dark:bg-slate-500/20 text-slate-500 dark:text-slate-300'
                          )}>
                            {String(idx + 1).padStart(2, '0')}
                          </div>
                          <div>
                            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{med.name}</h3>
                            <p className="text-sm text-slate-500 dark:text-slate-300">{med.dosage} • {med.frequency} • {med.notes || 'No notes'}</p>
                            <div className="mt-1 flex items-center gap-1 text-xs font-bold text-cyan-600 dark:text-cyan-300 uppercase tracking-wider">
                              <Bell className="h-3 w-3" />
                              {med.time}
                            </div>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button 
                            onClick={() => startEditing(med)}
                            className="p-2 rounded-full bg-cyan-500/10 text-cyan-500 hover:bg-cyan-500/20 transition"
                            title="Edit"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button 
                            onClick={() => toggleMedicine(med.id)} 
                            className={classNames(
                              'px-4 py-2 rounded-full text-xs font-bold transition',
                              med.enabled ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300' : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                            )}
                          >
                            {med.enabled ? 'Active' : 'Paused'}
                          </button>
                          <button onClick={() => deleteMedicine(med.id)} className="p-2 rounded-full bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 transition">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {todaysSchedule.length === 0 && (
                    <div className="text-center py-8 text-slate-500">No reminders set. Add one above.</div>
                  )}
                </div>
              </section>

              {/* Schemes */}
              <section className="bg-white/70 dark:bg-slate-900/50 backdrop-blur-xl border border-slate-200 dark:border-white/10 rounded-[28px] p-4 sm:p-5 shadow-lg">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-[0.28em] text-emerald-600 dark:text-slate-400 font-bold">Public Support</p>
                    <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">Health Schemes</h2>
                  </div>
                  <Info className="text-emerald-500" />
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {SCHEME_CARDS.map(card => (
                    <div key={card.title} className="bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/5 rounded-3xl p-4 transition hover:border-cyan-500/50 hover:bg-white dark:hover:bg-white/10">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">{card.title}</h3>
                        <span className="rounded-full bg-cyan-400/15 px-3 py-1 text-[10px] text-cyan-600 dark:text-cyan-200 font-bold uppercase tracking-wider">{card.badge}</span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-300">{card.description}</p>
                      <div className="mt-3 flex items-center justify-between gap-2">
                        {card.phone && (
                          <a href={`tel:${card.phone}`} className="flex items-center gap-1 text-[10px] font-bold bg-white dark:bg-white/10 px-2 py-1 rounded-lg text-slate-600 dark:text-slate-300">
                            <Phone className="h-3 w-3" /> {card.phone}
                          </a>
                        )}
                        <a href={card.href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-bold bg-cyan-500/10 px-2 py-1 rounded-lg text-cyan-600 dark:text-cyan-300 ml-auto">
                          <ExternalLink className="h-3 w-3" /> Visit Site
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Right Column: AI Chat & Emergency */}
            <div className="space-y-4">
              
              {/* AI Chat */}
              <section className="bg-white/70 dark:bg-slate-900/50 backdrop-blur-xl border border-slate-200 dark:border-white/10 rounded-[28px] p-4 sm:p-5 shadow-lg flex flex-col h-[500px]">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="h-10 w-10 rounded-2xl bg-cyan-500/10 text-cyan-500 flex items-center justify-center">
                      <MessageSquare className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.28em] text-cyan-600 dark:text-cyan-200/80 font-bold">Family Doctor</p>
                      <h2 className="mt-0.5 text-xl font-bold text-slate-900 dark:text-white">Dr. Aarav</h2>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {showClearConfirm ? (
                      <div className="flex items-center gap-1.5 bg-rose-500/10 border border-rose-500/20 px-2 py-1 rounded-2xl animate-fadeIn">
                        <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">Clear chat?</span>
                        <button
                          onClick={clearAllMessages}
                          disabled={isClearingChat}
                          className="px-2 py-0.5 bg-rose-500 hover:bg-rose-600 text-white text-[10px] font-bold rounded-xl transition disabled:opacity-50"
                        >
                          Yes
                        </button>
                        <button
                          onClick={() => setShowClearConfirm(false)}
                          disabled={isClearingChat}
                          className="px-2 py-0.5 bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-700 dark:text-slate-300 text-[10px] font-bold rounded-xl transition"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setShowClearConfirm(true)}
                        disabled={isClearingChat || (chatMessages.length <= 1 && chatMessages[0]?.role === 'assistant')}
                        title="Clear all messages"
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-semibold border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-rose-500/10 hover:text-rose-500 hover:border-rose-500/20 transition disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Clear All</span>
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto space-y-3 pr-2 scrollbar-thin">
                  {chatMessages.map((msg, i) => (
                    <div key={i} className={classNames('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
                      <div className={classNames(
                        'max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm', 
                        msg.role === 'user' ? 'bg-cyan-500 text-white' : 'bg-slate-200 dark:bg-white/10 text-slate-800 dark:text-slate-100'
                      )}>
                        {msg.text}
                      </div>
                    </div>
                  ))}
                  {isChatLoading && (
                    <div className="flex justify-start">
                      <div className="bg-slate-200 dark:bg-white/10 rounded-2xl px-4 py-3 text-sm animate-pulse text-slate-500">
                        Dr. Aarav is thinking...
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef}></div>
                </div>
                <form onSubmit={sendMessage} className="mt-4 flex gap-2">
                  <input 
                    value={draft} 
                    onChange={e => setDraft(e.target.value)} 
                    placeholder="Talk to Dr. Aarav..." 
                    className="flex-1 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-cyan-500/50 transition" 
                  />
                  <button className="p-3 rounded-2xl bg-cyan-500 text-white shadow-lg shadow-cyan-500/20 hover:bg-cyan-600 transition">
                    <SendHorizontal className="h-5 w-5" />
                  </button>
                </form>
              </section>

              {/* Emergency Search */}
              <section className="bg-white/70 dark:bg-slate-900/50 backdrop-blur-xl border border-slate-200 dark:border-white/10 rounded-[28px] p-4 sm:p-5 shadow-lg">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.28em] text-rose-600 dark:text-rose-200/80 font-bold">Emergency Hub</p>
                    <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">Nearby Care</h2>
                  </div>
                  <AlertCircle className="text-rose-500" />
                </div>

                <div className="mt-4 space-y-3">
                  <div className="flex flex-col gap-2">
                    <form onSubmit={searchEmergencyPlaces} className="flex gap-2">
                      <input 
                        value={placeQuery} 
                        onChange={e => setPlaceQuery(e.target.value)} 
                        placeholder="Search city or area..." 
                        className="flex-1 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-4 py-3 outline-none focus:ring-2 focus:ring-rose-500/50 transition" 
                      />
                      <button 
                        type="submit"
                        className="p-3 rounded-2xl bg-rose-500 text-white shadow-lg shadow-rose-500/20 hover:bg-rose-600 transition"
                      >
                        <Search className="h-5 w-5" />
                      </button>
                    </form>
                    <button 
                      onClick={useCurrentLocation}
                      className="flex items-center justify-center gap-2 w-full rounded-2xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 border border-cyan-500/20 py-3 text-sm font-bold hover:bg-cyan-500/20 transition"
                    >
                      <MapPin className="h-4 w-4" />
                      Use My Current Location
                    </button>
                  </div>

                  {locationError && <p className="text-xs text-rose-500 font-bold">{locationError}</p>}
                  {loadingPlaces && <p className="text-xs text-slate-500 animate-pulse">Detecting location and searching care...</p>}
                  {places.label && !loadingPlaces && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Results for: <span className="text-cyan-600 dark:text-cyan-300 font-bold">{citySearch}</span>
                    </p>
                  )}

                  <div className="grid gap-4 mt-4">
                    <div className="space-y-3">
                      <h3 className="text-sm font-bold uppercase tracking-widest text-slate-500 flex items-center gap-2">
                        <Stethoscope className="h-4 w-4" /> Hospitals
                      </h3>
                      <div className="space-y-2">
                        {places.hospitals.map(place => (
                          <div key={place.id} className="bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/5 rounded-2xl p-3">
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white">{place.name}</h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">{place.address}</p>
                            <div className="mt-2 flex gap-2">
                              <a href={`tel:${place.phone}`} className="flex items-center gap-1 text-[10px] font-bold bg-white dark:bg-white/10 px-2 py-1 rounded-lg text-slate-600 dark:text-slate-300">
                                <Phone className="h-3 w-3" /> Call
                              </a>
                              <a href={place.map} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-bold bg-cyan-500/10 px-2 py-1 rounded-lg text-cyan-600 dark:text-cyan-300">
                                <MapPin className="h-3 w-3" /> Map
                              </a>
                            </div>
                          </div>
                        ))}
                        {places.hospitals.length === 0 && !loadingPlaces && (
                          <p className="text-xs text-slate-500 italic">No hospitals found nearby.</p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <h3 className="text-sm font-bold uppercase tracking-widest text-slate-500 flex items-center gap-2">
                        <Pill className="h-4 w-4" /> Pharmacies
                      </h3>
                      <div className="space-y-2">
                        {places.pharmacies.map(place => (
                          <div key={place.id} className="bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/5 rounded-2xl p-3">
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white">{place.name}</h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">{place.address}</p>
                            <div className="mt-2 flex gap-2">
                              <a href={`tel:${place.phone}`} className="flex items-center gap-1 text-[10px] font-bold bg-white dark:bg-white/10 px-2 py-1 rounded-lg text-slate-600 dark:text-slate-300">
                                <Phone className="h-3 w-3" /> Call
                              </a>
                              <a href={place.map} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-bold bg-cyan-500/10 px-2 py-1 rounded-lg text-cyan-600 dark:text-cyan-300">
                                <MapPin className="h-3 w-3" /> Map
                              </a>
                            </div>
                          </div>
                        ))}
                        {places.pharmacies.length === 0 && !loadingPlaces && (
                          <p className="text-xs text-slate-500 italic">No pharmacies found nearby.</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </main>
        </>
      )}

      <footer className="mt-12 pt-8 border-t border-slate-200 dark:border-white/10 text-center space-y-4">
        <div className="flex flex-col items-center justify-center gap-2">
          <p className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-widest">Developed by OM BURADE</p>
          <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-8 text-xs text-slate-500 dark:text-slate-400 font-medium">
            <a href="tel:9067816121" className="flex items-center gap-1 hover:text-cyan-500 transition">
              <Phone className="h-3 w-3" /> 9067816121
            </a>
            <a href="mailto:omburade290404@gmail.com" className="flex items-center gap-1 hover:text-cyan-500 transition">
              <Mail className="h-3 w-3" /> omburade290404@gmail.com
            </a>
          </div>
        </div>
        <p className="text-[10px] text-slate-400 dark:text-slate-600 uppercase tracking-[0.3em]">© 2026 LifeSaver Hub • All Rights Reserved</p>
      </footer>
    </div>
  </div>
</div>
);
}

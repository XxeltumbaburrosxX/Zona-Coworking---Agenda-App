import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Calendar as CalendarIcon, Plus, PieChart, Share, FileText,
  LogOut, Clock, MapPin, Users, CheckCircle2, ChevronRight, Tag, Settings, Sparkles, HelpCircle, RotateCcw, Check, Lock, User as UserIcon
} from 'lucide-react';
import { db, auth } from './firebase';
import { collection, onSnapshot, query, doc, updateDoc } from 'firebase/firestore';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';

import { EventData, ROOMS, LOGO_COLOR, ICON_COLOR, getRoomForEvent, AgendaItemType, ADMIN_EMAIL, TECH_ADMIN_EMAIL, UserProfileEntry, getJuanAdminUid, isJuanUid, isJuanName, formatTime12h, formatTimeRange12h } from './types';
import { QuoteToReservationPrefill } from './types/quotes';
import { isQuotesModuleVisible } from './config/quotesConfig';
import { LoginScreen } from './components/LoginScreen';
import { ColorSelectionScreen } from './components/ColorSelectionScreen';
import { CalendarGrid } from './components/CalendarGrid';
import { AddEventModal } from './components/AddEventModal';
import { NewItemSelector } from './components/NewItemSelector';
import { MetricsDashboard } from './components/MetricsDashboard';
import { NextEventCounter } from './components/NextEventCounter';
import { PendingPreReservationsNotice } from './components/PendingPreReservationsNotice';
import { PendingPaymentsNotice } from './components/PendingPaymentsNotice';
import { InstallPWABanner } from './components/InstallPWABanner';
import { UserProfileModal } from './components/UserProfileModal';
import { TutorialModal } from './components/TutorialModal';
import { DocumentsModule } from './components/documents/DocumentsModule';
import { DEMO_DISPLAY_NAME, DEMO_PROFILE_COLOR, isDemoEmail } from './config/demoConfig';
import { demoAuth, demoDb, demoProjectId, isDemoFirebaseReady } from './demo/demoFirebase';
import { DemoRuntimeProvider } from './demo/DemoRuntimeContext';
import { ensureDemoSeeded } from './demo/demoSeedData';
import { DemoSetupErrorScreen } from './components/DemoSetupErrorScreen';

// A beautifully minimal layout
export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authSource, setAuthSource] = useState<'prod' | 'demo' | null>(null);
  const [prodBlockError, setProdBlockError] = useState('');
  const [authInitialized, setAuthInitialized] = useState(false);
  const [demoSeedReady, setDemoSeedReady] = useState(false);
  const [demoSeedError, setDemoSeedError] = useState<{ code?: string; message: string; step?: string } | null>(null);
  const [demoSeedAttempt, setDemoSeedAttempt] = useState(0);
  const [events, setEvents] = useState<EventData[]>([]);
  const [isEventsLoading, setIsEventsLoading] = useState(true);
  
  // User Config State
  const [usersConfig, setUsersConfig] = useState<Record<string, string>>({});
  const [usersProfile, setUsersProfile] = useState<Record<string, UserProfileEntry>>({});
  const [isColorSelectionRequired, setIsColorSelectionRequired] = useState(false);
  const [userConfigLoaded, setUserConfigLoaded] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDateStr, setSelectedDateStr] = useState<string>(new Date().toISOString().split('T')[0]);
  const [activeMenu, setActiveMenu] = useState<'agenda' | 'metrics' | 'documents'>('agenda');

  const isDemoSession =
    authSource === 'demo' &&
    Boolean(user && isDemoEmail(user.email) && isDemoFirebaseReady && demoDb && demoAuth && demoProjectId);
  const activeDb = isDemoSession ? demoDb : db;
  const activeAuth = isDemoSession ? demoAuth : auth;

  const normalizedUserEmail = user?.email?.toLowerCase().trim();
  const isAdmin = !isDemoSession && normalizedUserEmail === ADMIN_EMAIL.toLowerCase();
  const isTechAdmin = !isDemoSession && normalizedUserEmail === TECH_ADMIN_EMAIL.toLowerCase();
  const canAccessMetrics = isAdmin || isTechAdmin || isDemoSession;
  const canAccessQuotes = isDemoSession || isQuotesModuleVisible(user?.email);

  useEffect(() => {
    if (!canAccessMetrics && activeMenu === 'metrics') {
      setActiveMenu('agenda');
    }
    if (!canAccessQuotes && activeMenu === 'documents') {
      setActiveMenu('agenda');
    }
  }, [canAccessMetrics, canAccessQuotes, activeMenu]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSelectorOpen, setIsSelectorOpen] = useState(false);
  const [initialItemType, setInitialItemType] = useState<AgendaItemType>('reserva');
  const [editingEvent, setEditingEvent] = useState<EventData | null>(null);
  const [quoteReservationDraft, setQuoteReservationDraft] = useState<{
    prefill: QuoteToReservationPrefill;
    markConverted: (eventId: string) => Promise<void>;
  } | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [selectedRoomFilter, setSelectedRoomFilter] = useState<string>('Todos');
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);

  const handleSelectNewItemType = (type: AgendaItemType) => {
    setIsSelectorOpen(false);
    setQuoteReservationDraft(null);
    setInitialItemType(type);
    setEditingEvent(null);
    setIsModalOpen(true);
  };

  const handleToggleReminder = async (e: React.MouseEvent, evt: EventData) => {
    e.stopPropagation();
    if (!activeDb) return;
    const newCompleted = !evt.isCompleted;
    try {
      await updateDoc(doc(activeDb, 'events', evt.id), {
        isCompleted: newCompleted,
        completedAt: newCompleted ? Date.now() : null
      });
    } catch (err) {
      console.error('Error toggling reminder status:', err);
    }
  };

  useEffect(() => {
    if (!authInitialized || !user) return;
    const key = `tutorial_general_seen_${user.uid}`;
    try {
      const hasSeen = localStorage.getItem(key);
      if (!hasSeen) {
        setIsTutorialOpen(true);
      }
    } catch {
      // storage fallback
    }
  }, [authInitialized, user]);

  const filterRoomsMap = [
    { label: 'Todos', ids: [] },
    { label: 'Planta Baja', ids: ['1', '2', '3', '4'] },
    { label: 'Mezzanina', ids: ['5', '6', '7', '8', '9', '10'] },
    { label: 'Río Morichal', ids: ['1'] },
    { label: 'Río Guanipa', ids: ['2'] },
    { label: 'Río Tigre', ids: ['3'] },
    { label: 'Cocina de Ríos', ids: ['4'] },
    { label: 'Río San Juan', ids: ['5'] },
    { label: 'Río Caripe', ids: ['6'] },
    { label: 'Río Amana', ids: ['7'] },
    { label: 'Río Guarapiche II', ids: ['8'] },
    { label: 'Río Mapirito', ids: ['9'] },
    { label: 'Río Guarapiche I', ids: ['10'] },
  ];

  useEffect(() => {
    let prodResolved = !auth;
    let demoResolved = !(isDemoFirebaseReady && demoAuth);
    let prodUser: User | null = null;
    let currentDemoUser: User | null = null;

    const syncSession = () => {
      if (currentDemoUser && isDemoEmail(currentDemoUser.email)) {
        setUser(currentDemoUser);
        setAuthSource('demo');
      } else if (prodUser) {
        setUser(prodUser);
        setAuthSource('prod');
        setDemoSeedReady(false);
        setDemoSeedError(null);
      } else {
        setUser(null);
        setAuthSource(null);
        setDemoSeedReady(false);
        setDemoSeedError(null);
        setEvents([]);
        setUsersConfig({});
        setUsersProfile({});
        setUserConfigLoaded(false);
        setIsColorSelectionRequired(false);
        setIsEventsLoading(true);
      }
      if (prodResolved && demoResolved) {
        setAuthInitialized(true);
      }
    };

    const unsubProd = auth
      ? onAuthStateChanged(auth, (currentUser) => {
          // Seguridad absoluta: si demo@zonacoworking.com llegara a existir en producción, se bloquea y cierra sesión de inmediato.
          if (currentUser && isDemoEmail(currentUser.email)) {
            prodUser = null;
            setProdBlockError(
              'Acceso bloqueado: la cuenta de demostración no tiene permitido conectarse al Firebase de producción. Configura el proyecto independiente VITE_DEMO_FIREBASE_*.'
            );
            signOut(auth).catch(() => {});
          } else {
            if (currentUser) setProdBlockError('');
            prodUser = currentUser;
          }
          prodResolved = true;
          syncSession();
        })
      : undefined;

    const unsubDemo =
      isDemoFirebaseReady && demoAuth
        ? onAuthStateChanged(demoAuth, (candidate) => {
            if (candidate && !isDemoEmail(candidate.email)) {
              currentDemoUser = null;
              signOut(demoAuth).catch(() => {});
            } else {
              if (candidate) setProdBlockError('');
              currentDemoUser = candidate;
            }
            demoResolved = true;
            syncSession();
          })
        : undefined;

    if (prodResolved && demoResolved) {
      setAuthInitialized(true);
    }

    return () => {
      unsubProd?.();
      unsubDemo?.();
    };
  }, []);

  // Seed fictional data once when authenticated into the isolated demo Firebase project
  useEffect(() => {
    if (!isDemoSession || !demoDb || !user) return;
    let cancelled = false;
    setDemoSeedReady(false);
    setDemoSeedError(null);
    setIsColorSelectionRequired(false);

    const runSeed = async () => {
      try {
        if (demoSeedAttempt > 0) {
          await user.reload().catch(() => {});
          await user.getIdToken(true).catch(() => {});
        }
        await ensureDemoSeeded(demoDb, user, db);
        if (!cancelled) {
          setDemoSeedError(null);
          setDemoSeedReady(true);
        }
      } catch (err) {
        if (cancelled) return;
        const code = (err as { code?: string })?.code;
        const step = (err as { demoStep?: string })?.demoStep;
        const message =
          err instanceof Error
            ? err.message
            : 'No fue posible inicializar los datos ficticios de demostración.';
        if (code === 'permission-denied') {
          console.warn('Demo Firestore setup required (permission-denied):', step || message);
        } else {
          console.error('Error initializing isolated demo data:', err);
        }
        setDemoSeedReady(false);
        setDemoSeedError({ code, message, step });
      }
    };

    runSeed();

    return () => {
      cancelled = true;
    };
  }, [isDemoSession, user, demoSeedAttempt]);

  // Listen to users_config for all users on activeDb (prod OR isolated demo)
  useEffect(() => {
    if (!user || !activeDb) return;
    if (isDemoSession && (!demoSeedReady || demoSeedError)) return;

    const unsubUsers = onSnapshot(
      collection(activeDb, 'users_config'),
      (snapshot) => {
        const configMap: Record<string, string> = {};
        const profileMap: Record<string, UserProfileEntry> = {};
        let currentUserHasColor = false;
        snapshot.forEach(docSnap => {
          const data = docSnap.data();
          if (data.color) {
            configMap[docSnap.id] = data.color;
          }
          profileMap[docSnap.id] = {
            color: data.color || '',
            displayName: data.displayName || '',
            email: data.email || '',
            linkedOldUids: Array.isArray(data.linkedOldUids) ? data.linkedOldUids : []
          };
          if (docSnap.id === user.uid && data.color) {
            currentUserHasColor = true;
          }
        });

        if (isDemoSession) {
          if (!configMap[user.uid]) configMap[user.uid] = DEMO_PROFILE_COLOR;
          if (!profileMap[user.uid]) {
            profileMap[user.uid] = {
              color: DEMO_PROFILE_COLOR,
              displayName: DEMO_DISPLAY_NAME,
              email: user.email || '',
              linkedOldUids: [],
            };
          }
          setUsersConfig(configMap);
          setUsersProfile(profileMap);
          setIsColorSelectionRequired(false);
          setUserConfigLoaded(true);
          return;
        }

        // Unify Juan's active metrics profile color across any old Juan UIDs / linked UIDs
        const juanAdminUid = getJuanAdminUid(profileMap);
        const juanUnifiedColor = juanAdminUid ? profileMap[juanAdminUid]?.color : undefined;
        if (juanAdminUid && juanUnifiedColor) {
          Object.keys(profileMap).forEach(uid => {
            if (isJuanUid(uid, profileMap)) {
              configMap[uid] = juanUnifiedColor;
            }
          });
          (profileMap[juanAdminUid]?.linkedOldUids || []).forEach(oldUid => {
            const oldEmail = (profileMap[oldUid]?.email || '').trim().toLowerCase();
            if (oldUid && oldEmail !== TECH_ADMIN_EMAIL) {
              configMap[oldUid] = juanUnifiedColor;
            }
          });
        }

        setUsersConfig(configMap);
        setUsersProfile(profileMap);
        setIsColorSelectionRequired(!currentUserHasColor);
        setUserConfigLoaded(true);
      },
      (err) => {
        console.error('Error listening to users_config:', err);
        const code = (err as { code?: string })?.code;
        if (isDemoSession && code === 'permission-denied') {
          setDemoSeedReady(false);
          setDemoSeedError({ code, message: err.message });
          return;
        }
        setUserConfigLoaded(true);
      }
    );
    return () => unsubUsers();
  }, [user, activeDb, isDemoSession, demoSeedReady, demoSeedError]);

  useEffect(() => {
    if (!user || !activeDb) return;
    if (isDemoSession && (!demoSeedReady || demoSeedError)) return;
    setIsEventsLoading(true);
    const q = query(collection(activeDb, 'events'));
    const unsubEvents = onSnapshot(
      q,
      (snapshot) => {
        const liveEvents: EventData[] = [];
        snapshot.forEach(doc => liveEvents.push({ id: doc.id, ...doc.data() } as EventData));
        setEvents(liveEvents);
        setIsEventsLoading(false);
      },
      (err) => {
        console.error('Error listening to events:', err);
        const code = (err as { code?: string })?.code;
        if (isDemoSession && code === 'permission-denied') {
          setDemoSeedReady(false);
          setDemoSeedError({ code, message: err.message });
          return;
        }
        setIsEventsLoading(false);
      }
    );
    return () => unsubEvents();
  }, [user, activeDb, isDemoSession, demoSeedReady, demoSeedError]);

  if (!authInitialized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="w-8 h-8 rounded-full border-2 border-brand-orange/20 border-t-brand-orange animate-spin"></div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen onLoginSuccess={() => {}} externalError={prodBlockError} />;
  }

  if (isDemoSession && demoSeedError) {
    return (
      <DemoSetupErrorScreen
        user={user}
        projectId={demoProjectId}
        errorCode={demoSeedError.code}
        errorStep={demoSeedError.step}
        errorMessage={demoSeedError.message}
        retrying={false}
        onRetry={() => setDemoSeedAttempt((n) => n + 1)}
        onSignOut={() => {
          if (demoAuth) signOut(demoAuth).catch(() => {});
        }}
      />
    );
  }

  if (isDemoSession && !demoSeedReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 gap-3 text-slate-600">
        <div className="w-8 h-8 rounded-full border-2 border-teal-600/20 border-t-teal-600 animate-spin"></div>
        <p className="text-xs font-semibold">Preparando entorno de demostración aislado...</p>
      </div>
    );
  }

  if (!isDemoSession && userConfigLoaded && isColorSelectionRequired) {
    return <ColorSelectionScreen onComplete={() => setIsColorSelectionRequired(false)} />;
  }

  const activeFilterInfo = filterRoomsMap.find(f => f.label === selectedRoomFilter);
  
  const filteredEvents = events.filter(e => {
    if (selectedRoomFilter === 'Todos') return true;
    const room = getRoomForEvent(e);
    if (!room) return false;
    return activeFilterInfo?.ids.includes(room.id);
  });

  // Derived state for selected day
  const dayEvents = filteredEvents
    .filter(e => e.date === selectedDateStr)
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

  const formattedSelectedDate = new Date(selectedDateStr + 'T12:00:00').toLocaleDateString('es-ES', { 
    weekday: 'long', day: 'numeric', month: 'long' 
  });

  const juanAdminUid = getJuanAdminUid(usersProfile);
  const juanUnifiedColor = juanAdminUid ? usersConfig[juanAdminUid] : undefined;
  const juanUnifiedFirstName = juanAdminUid && usersProfile[juanAdminUid]?.displayName
    ? usersProfile[juanAdminUid].displayName!.trim().split(' ')[0]
    : undefined;

  const getEventCreatorColor = (evt: EventData, fallback: string) => {
    if (usersConfig[evt.createdBy]) return usersConfig[evt.createdBy];
    if (juanUnifiedColor && (isJuanUid(evt.createdBy, usersProfile) || isJuanName(evt.createdBy_Name))) {
      return juanUnifiedColor;
    }
    return fallback;
  };

  const getEventCreatorFirstName = (evt: EventData, fallback = 'Staff') => {
    if (isJuanUid(evt.createdBy, usersProfile) || (!usersProfile[evt.createdBy] && isJuanName(evt.createdBy_Name))) {
      return juanUnifiedFirstName || evt.createdBy_Name?.split(' ')[0] || 'Juan';
    }
    const profName = usersProfile[evt.createdBy]?.displayName;
    if (profName) return profName.trim().split(' ')[0];
    return evt.createdBy_Name?.split(' ')[0] || fallback;
  };


  const currentDisplayName = isDemoSession
    ? DEMO_DISPLAY_NAME
    : usersProfile[user.uid]?.displayName || user.displayName || 'Staff Zona';

  const appTree = (
    <div className="flex flex-col h-screen w-full overflow-hidden bg-[#F3F4F6] text-slate-800">
      <InstallPWABanner />
        
      <div className="font-sans app-layout flex-1 overflow-hidden">
        {showLogoutConfirm && (
          <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
            <div className="bg-white rounded-3xl shadow-xl w-full max-w-sm p-6 animate-in fade-in zoom-in-95 duration-200">
              <h3 className="text-xl font-display font-bold text-brand-blue mb-2">¿Cerrar Sesión?</h3>
              <p className="text-sm text-slate-600 mb-8 font-medium">
                {isDemoSession
                  ? 'Estás a punto de salir de la cuenta de demostración.'
                  : 'Estás a punto de salir de tu cuenta.'}
              </p>
              <div className="flex justify-end gap-3">
                <button 
                  onClick={() => setShowLogoutConfirm(false)} 
                  className="px-4 py-2 font-semibold text-slate-500 hover:bg-slate-100 rounded-xl transition-colors text-sm"
                >
                  Cancelar
                </button>
                <button 
                  onClick={() => {
                    setShowLogoutConfirm(false);
                    if (activeAuth) signOut(activeAuth);
                  }} 
                  className="px-5 py-2 font-semibold text-white bg-red-500 hover:bg-red-600 rounded-xl transition-colors shadow-sm shadow-red-500/20 flex items-center gap-2 text-sm"
                >
                  <LogOut size={16} /> Salir
                </button>
              </div>
            </div>
          </div>
        )}

      <TutorialModal 
        isOpen={isTutorialOpen} 
        onClose={() => setIsTutorialOpen(false)} 
        userId={user?.uid}
      />

      <NewItemSelector
        isOpen={isSelectorOpen}
        onClose={() => setIsSelectorOpen(false)}
        onSelect={handleSelectNewItemType}
      />

      {isModalOpen && <AddEventModal 
        onClose={() => {
          setIsModalOpen(false);
          setEditingEvent(null);
          setQuoteReservationDraft(null);
        }} 
        selectedDateStr={selectedDateStr}
        editingEvent={editingEvent}
        initialItemType={initialItemType}
        usersProfile={usersProfile}
        quotePrefill={quoteReservationDraft?.prefill || null}
        onQuoteConverted={async (_quoteId, eventId) => {
          if (quoteReservationDraft) {
            await quoteReservationDraft.markConverted(eventId);
          }
        }}
      />}
      
      {/* 1. Left Sidebar Navigation - Minimal & Elegant */}
      <aside className="desktop-sidebar">
        <div className="p-8 pb-4">
          <div className="mb-12 space-y-2.5">
            <img src={LOGO_COLOR} alt="Zona Coworking" className="h-8 w-auto" />
            {isDemoSession && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-[10px] font-extrabold tracking-wider uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-600" />
                <span>MODO DEMOSTRACIÓN</span>
              </div>
            )}
          </div>
          
          <nav className="space-y-1">
            <button 
              onClick={() => setActiveMenu('agenda')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all text-sm font-medium ${
                activeMenu === 'agenda' 
                  ? 'bg-brand-blue text-white shadow-sm' 
                  : 'text-slate-500 hover:bg-slate-50 hover:text-brand-blue'
              }`}
            >
              <CalendarIcon size={18} /> Resumen de Agenda
            </button>

            {canAccessMetrics && (
              <button 
                onClick={() => setActiveMenu('metrics')}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all text-sm font-medium ${
                  activeMenu === 'metrics' 
                    ? 'bg-brand-blue text-white shadow-sm' 
                    : 'text-slate-500 hover:bg-slate-50 hover:text-brand-blue'
                }`}
              >
                <PieChart size={18} /> Métricas y Reportes
              </button>
            )}

            {canAccessQuotes && (
              <button 
                onClick={() => setActiveMenu('documents')}
                className={`w-full flex items-center justify-between gap-2 px-4 py-3 rounded-xl transition-all text-sm font-medium ${
                  activeMenu === 'documents' 
                    ? 'bg-brand-blue text-white shadow-sm' 
                    : 'text-slate-500 hover:bg-slate-50 hover:text-brand-blue'
                }`}
              >
                <span className="flex items-center gap-3">
                  <FileText size={18} /> Documentos
                </span>
                <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-md ${
                  isDemoSession
                    ? activeMenu === 'documents'
                      ? 'bg-white/15 text-teal-100'
                      : 'bg-teal-50 text-teal-700 border border-teal-200'
                    : activeMenu === 'documents'
                    ? 'bg-white/15 text-amber-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}>
                  {isDemoSession ? 'Demo' : 'Eval'}
                </span>
              </button>
            )}
          </nav>
        </div>

        <div className="p-6 border-t border-slate-100 mt-auto">
          {isDemoSession ? (
            <div className="flex items-center gap-3 p-2 -mx-2 rounded-2xl mb-4">
              <div 
                className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold shadow-sm shrink-0"
                style={{ backgroundColor: DEMO_PROFILE_COLOR }}
              >
                {DEMO_DISPLAY_NAME.charAt(0).toUpperCase()}
              </div>
              <div className="overflow-hidden">
                <p className="text-sm font-semibold text-brand-blue truncate max-w-[135px]">
                  {DEMO_DISPLAY_NAME}
                </p>
                <p className="text-xs text-slate-500 truncate max-w-[135px]">
                  {user.email}
                </p>
              </div>
            </div>
          ) : (
            <div 
              onClick={() => setIsProfileModalOpen(true)}
              className="flex items-center justify-between p-2 -mx-2 rounded-2xl hover:bg-slate-50 transition-all cursor-pointer group mb-4"
              title="Configurar Perfil"
            >
              <div className="flex items-center gap-3 overflow-hidden">
                <div 
                  className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold shadow-sm transition-transform group-hover:scale-105"
                  style={{ backgroundColor: usersConfig[user.uid] || '#182865' }}
                >
                  {currentDisplayName.charAt(0).toUpperCase()}
                </div>
                <div className="overflow-hidden">
                  <p className="text-sm font-semibold text-brand-blue truncate max-w-[120px]">
                    {currentDisplayName}
                  </p>
                  <p className="text-xs text-slate-500 truncate max-w-[120px]">
                    {usersProfile[user.uid]?.email || user.email}
                  </p>
                </div>
              </div>
              <div className="text-slate-400 group-hover:text-brand-orange hover:bg-slate-100 p-1.5 rounded-lg transition-colors">
                <Settings size={15} className="group-hover:rotate-45 transition-transform duration-300" />
              </div>
            </div>
          )}
          <button 
            onClick={() => setShowLogoutConfirm(true)}
            className="w-full flex justify-center items-center gap-2 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer animate-none"
          >
            <LogOut size={16} /> Cerrar Sesión
          </button>
        </div>
      </aside>

      {/* 2. Main Content Area */}
      <main className="main-content hide-scrollbar relative">
        <div className="desktop-main-container">
            {/* Mobile Header */}
            <header className="mobile-header flex items-center justify-between p-4 mb-4 bg-white rounded-2xl shadow-sm md:hidden shrink-0 gap-2">
              {isDemoSession ? (
                <div className="flex items-center gap-2 shrink-0">
                  <div 
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs"
                    style={{ backgroundColor: DEMO_PROFILE_COLOR }}
                  >
                    {DEMO_DISPLAY_NAME.charAt(0).toUpperCase()}
                  </div>
                  <div className="text-left">
                    <p className="text-[11px] font-bold text-brand-blue leading-tight truncate max-w-[92px]">
                      {DEMO_DISPLAY_NAME}
                    </p>
                    <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wider text-teal-700">
                      <span className="w-1.5 h-1.5 rounded-full bg-teal-600" />
                      MODO DEMO
                    </span>
                  </div>
                </div>
              ) : (
                <div 
                  onClick={() => setIsProfileModalOpen(true)}
                  className="flex items-center gap-2 cursor-pointer group shrink-0"
                  title="Configurar Perfil"
                >
                  <div 
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs"
                    style={{ backgroundColor: usersConfig[user.uid] || '#182865' }}
                  >
                    {currentDisplayName.charAt(0).toUpperCase()}
                  </div>
                  <div className="hidden xs:block text-left">
                    <p className="text-[11px] font-bold text-brand-blue truncate max-w-[80px]">
                      {currentDisplayName}
                    </p>
                  </div>
                </div>
              )}
              <img src={ICON_COLOR} alt="Zona Coworking" className="h-8 w-8 object-contain" />
              <div className="flex items-center gap-1 shrink-0">
                {canAccessQuotes && (
                  <button
                    onClick={() => setActiveMenu(activeMenu === 'documents' ? 'agenda' : 'documents')}
                    className={`p-2 rounded-xl transition-colors ${
                      activeMenu === 'documents'
                        ? 'bg-brand-blue text-white'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-brand-blue'
                    }`}
                    title="Documentos (Evaluación)"
                    aria-label="Documentos"
                  >
                    <FileText size={19} />
                  </button>
                )}
                <button onClick={() => setShowLogoutConfirm(true)} className="text-slate-400 hover:text-red-500 p-2 shrink-0">
                  <LogOut size={20} />
                </button>
              </div>
            </header>
            
            <div className="w-full">
              {activeMenu === 'agenda' && (
                <>
                  <header className="mb-6 mt-2 flex flex-col sm:flex-row sm:justify-between sm:items-end gap-3 px-4 md:px-0">
                    <div>
                      <div className="flex items-center justify-between sm:justify-start gap-2">
                        <h1 className="text-2xl md:text-3xl font-display font-bold text-brand-blue tracking-tight">Hub de Reservas</h1>
                        <button
                          onClick={() => setIsTutorialOpen(true)}
                          className="md:hidden flex items-center gap-1.5 bg-blue-50 text-brand-blue border border-blue-200/80 px-2.5 py-1 rounded-lg font-bold text-[11px] hover:bg-blue-100 transition-colors cursor-pointer"
                          title="Ver guía de novedades"
                        >
                          <Sparkles size={13} className="text-brand-orange" />
                          <span>Novedades</span>
                        </button>
                      </div>
                      <p className="text-[#6b7280] text-xs md:text-sm mt-1">Coordinación de actividades y ocupación en tiempo real</p>
                    </div>
                    <div className="hidden md:flex items-center gap-3">
                      <button
                        onClick={() => setIsTutorialOpen(true)}
                        className="flex items-center gap-2 bg-blue-50 text-brand-blue border border-blue-200/80 px-4 py-2.5 rounded-xl font-bold text-xs hover:bg-blue-100/80 transition-colors cursor-pointer"
                        title="Ver guía de novedades"
                      >
                        <Sparkles size={15} className="text-brand-orange" />
                        <span>Novedades y Guía</span>
                      </button>
                      <button 
                        onClick={() => {
                          setIsSelectorOpen(true);
                        }}
                        className="flex items-center gap-2 bg-brand-orange text-white px-5 py-2.5 rounded-xl font-bold text-sm hover:bg-[#E68505] transition-colors shadow-sm shadow-orange-500/20 cursor-pointer"
                      >
                        <Plus size={16} /> Agendar
                      </button>
                    </div>
                  </header>
                  <div className="px-4 md:px-0">
                    <PendingPaymentsNotice
                      events={events}
                      currentUser={user}
                      usersProfile={usersProfile}
                      onSelectEvent={(evt) => {
                        setEditingEvent(evt);
                        setIsModalOpen(true);
                      }}
                    />
                    <PendingPreReservationsNotice 
                      events={events}
                      onSelectEvent={(evt) => {
                        setEditingEvent(evt);
                        setIsModalOpen(true);
                      }}
                    />
                    <NextEventCounter
                      events={events}
                      isLoading={isEventsLoading}
                      onSelectEvent={(evt) => {
                        setEditingEvent(evt);
                        setIsModalOpen(true);
                      }}
                      onViewFullAgenda={() => {
                        setActiveMenu('agenda');
                        requestAnimationFrame(() => {
                          document
                            .getElementById('agenda-calendar-section')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        });
                      }}
                    />
                  </div>
                </>
              )}

              <AnimatePresence mode="wait">
                {activeMenu === 'agenda' ? (
                  <motion.div 
                    key="agenda"
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -15 }}
                    transition={{ duration: 0.25, ease: "easeInOut" }}
                    id="agenda-calendar-section"
                    className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start px-4 md:px-0 scroll-mt-4"
                  >
                    {/* Left Side: Calendar Component */}
                    <div className="lg:col-span-5 relative">
                      
                      {/* FILTRO POR ESPACIO (PILLS) */}
                      <div className="mb-4 w-full overflow-x-auto hide-scrollbar touch-pan-x">
                        <div className="flex items-center gap-2 pb-2 min-w-max">
                          {filterRoomsMap.map((filter) => (
                            <button
                              key={filter.label}
                              onClick={() => setSelectedRoomFilter(filter.label)}
                              className={`px-4 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap min-h-[44px] flex items-center justify-center ${
                                selectedRoomFilter === filter.label 
                                  ? 'bg-brand-blue text-white shadow-md shadow-blue-900/10' 
                                  : 'bg-white text-slate-500 border border-slate-200 hover:border-brand-blue/30 hover:bg-slate-50'
                              }`}
                            >
                              {filter.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <CalendarGrid 
                        events={filteredEvents} 
                        usersConfig={usersConfig}
                        usersProfile={usersProfile}
                        selectedDateStr={selectedDateStr} 
                        onSelectDate={setSelectedDateStr}
                        currentDate={currentDate}
                        setCurrentDate={setCurrentDate}
                      />
                    </div>

                    {/* Right Side: Flowing list of events */}
                    <div className="lg:col-span-7">
                      <div className="flex items-center justify-between mb-6">
                        <h3 className="text-lg font-display font-bold text-brand-blue capitalize">
                          {formattedSelectedDate}
                        </h3>
                        <span className="text-xs font-semibold px-2.5 py-1 bg-brand-blue/10 text-brand-blue rounded-full">
                          {dayEvents.length} {dayEvents.length === 1 ? 'evento' : 'eventos'}
                        </span>
                      </div>

                      <AnimatePresence mode="popLayout">
                        {isEventsLoading ? (
                          <motion.div key="skeleton-events" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
                            <div className="h-28 bg-slate-200 animate-pulse rounded-2xl w-full"></div>
                            <div className="h-28 bg-slate-200 animate-pulse rounded-2xl w-full"></div>
                            <div className="h-28 bg-slate-200 animate-pulse rounded-2xl w-full"></div>
                          </motion.div>
                        ) : dayEvents.length === 0 ? (
                          <motion.div 
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            className="flex flex-col items-center justify-center p-12 text-center border border-dashed border-slate-200 rounded-2xl bg-white/50"
                          >
                            <div className="w-12 h-12 bg-white rounded-xl shadow-sm flex items-center justify-center text-slate-300 border border-slate-100 mb-4">
                              <CalendarIcon size={24} />
                            </div>
                            <p className="text-slate-500 font-medium text-sm">No hay eventos agendados para este día. ¡Agrega el primero!</p>
                            <button onClick={() => setIsModalOpen(true)} className="mt-4 text-brand-orange text-sm font-bold bg-brand-orange/10 px-4 py-2 rounded-xl hover:bg-brand-orange hover:text-white transition-colors">
                              Agendar un evento
                            </button>
                          </motion.div>
                        ) : (
                          <div className="space-y-4">
                            {dayEvents.map((evt, idx) => {
                              const room = getRoomForEvent(evt);
                              
                              const total = evt.totalCost || 0;
                              const dUSD = evt.depositUSD || 0;
                              const rate = evt.exchangeRate || 1;
                              const dBS = evt.depositBS ? (evt.depositBS / rate) : 0;
                              const remaining = total - (dUSD + dBS);
                              const totalPaid = dUSD + dBS;
                              
                              let paymentBadge = null;
                              if (total > 0) {
                                if (totalPaid === 0) {
                                  paymentBadge = <div className="flex items-center text-[10px] sm:text-xs font-medium bg-red-50 text-red-600 px-2.5 py-1 rounded-lg border border-red-200 gap-1.5 shrink-0"><span className="w-1.5 h-1.5 rounded-full bg-red-500"></span> Deuda Total</div>;
                                } else if (remaining > 0) {
                                  paymentBadge = <div className="flex items-center text-[10px] sm:text-xs font-medium bg-yellow-50 text-yellow-700 px-2.5 py-1 rounded-lg border border-yellow-200 gap-1.5 shrink-0"><span className="w-1.5 h-1.5 rounded-full bg-yellow-500"></span> Abonado (Resta ${remaining.toFixed(2)})</div>;
                                } else {
                                  paymentBadge = <div className="flex items-center text-[10px] sm:text-xs font-medium bg-green-50 text-green-700 px-2.5 py-1 rounded-lg border border-green-200 gap-1.5 shrink-0"><span className="w-1.5 h-1.5 rounded-full bg-green-500"></span> Pagado Total</div>;
                                }
                              }

                              if (evt.itemType === 'recordatorio') {
                                const isDone = !!evt.isCompleted;
                                return (
                                  <motion.div 
                                    key={evt.id}
                                    onClick={() => {
                                      setEditingEvent(evt);
                                      setIsModalOpen(true);
                                    }}
                                    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -50, scale: 0.95, transition: { duration: 0.2 } }}
                                    transition={{ delay: idx * 0.05 }}
                                    className={`group bg-white border ${isDone ? 'border-emerald-200/80 hover:border-emerald-400 bg-slate-50/50' : 'border-amber-200/80 hover:border-amber-400'} rounded-2xl p-5 shadow-sm hover:shadow-md transition-all cursor-pointer relative overflow-hidden`}
                                  >
                                    <div className={`absolute top-0 left-0 bottom-0 w-1.5 ${isDone ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                                    
                                    <div className="flex justify-between items-start mb-1.5 pl-2 gap-2">
                                      <div className="flex items-start gap-2.5 min-w-0 pr-2">
                                        <button
                                          type="button"
                                          onClick={(e) => handleToggleReminder(e, evt)}
                                          className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                            isDone
                                              ? 'bg-emerald-500 border-emerald-500 text-white'
                                              : 'border-amber-400 bg-white hover:bg-amber-50 text-transparent'
                                          }`}
                                          title={isDone ? 'Marcar como pendiente' : 'Marcar como completado'}
                                        >
                                          <Check size={13} strokeWidth={3} className={isDone ? 'block' : 'hidden'} />
                                        </button>
                                        <h4 className={`text-base font-bold leading-tight min-w-0 ${
                                          isDone ? 'text-slate-400 line-through font-normal' : 'text-slate-800'
                                        }`}>
                                          {evt.eventName}
                                        </h4>
                                      </div>
                                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                                        <div className={`flex items-center text-[10px] sm:text-xs font-bold px-2.5 py-1 rounded-lg border gap-1.5 shrink-0 ${
                                          isDone
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                            : 'bg-amber-50 text-amber-900 border-amber-300'
                                        }`}>
                                          <span className={`w-1.5 h-1.5 rounded-full ${isDone ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
                                          <span>{isDone ? 'Completado' : 'Recordatorio'}</span>
                                        </div>
                                        {evt.startTime ? (
                                          <div className="flex items-center text-[11px] sm:text-xs font-bold bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-lg border border-slate-200/80 tabular-nums">
                                            <Clock size={12} className="mr-1 text-amber-600 stroke-[2.5]" />
                                            {formatTime12h(evt.startTime)}
                                          </div>
                                        ) : (
                                          <div className="flex items-center text-[10px] sm:text-xs font-medium bg-slate-100 text-slate-500 px-2 py-0.5 rounded-lg">
                                            Todo el día
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                    
                                    <p className={`text-sm mb-4 pl-2 font-medium ${isDone ? 'text-slate-400' : 'text-slate-500'}`}>
                                      {evt.assignedTo ? `Responsable: ${evt.assignedTo}` : (evt.notes ? evt.notes : 'Nota interna')}
                                    </p>
                                    
                                    <div className="flex flex-wrap items-center gap-4 pl-2 pt-3.5 border-t border-slate-50 text-xs font-medium text-slate-400">
                                      <div className={`flex items-center gap-1 font-semibold ${isDone ? 'text-emerald-700' : 'text-amber-700'}`}>
                                        <span>{isDone ? '✓ Tarea completada' : '📌 Tarea interna'}</span>
                                      </div>
                                      <div className="flex items-center gap-1.5 ml-auto">
                                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: getEventCreatorColor(evt, isDone ? '#10B981' : '#F59E0B') }} title={evt.createdBy_Name}></span>
                                        <span className="text-[10px] uppercase text-slate-400">{getEventCreatorFirstName(evt)}</span>
                                      </div>
                                    </div>
                                  </motion.div>
                                );
                              }

                              if (evt.itemType === 'reunion') {
                                return (
                                  <motion.div 
                                    key={evt.id}
                                    onClick={() => {
                                      setEditingEvent(evt);
                                      setIsModalOpen(true);
                                    }}
                                    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -50, scale: 0.95, transition: { duration: 0.2 } }}
                                    transition={{ delay: idx * 0.05 }}
                                    className="group bg-white border border-purple-200/80 hover:border-purple-400 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all cursor-pointer relative overflow-hidden"
                                  >
                                    <div className="absolute top-0 left-0 bottom-0 w-1.5 bg-purple-600" />
                                    
                                    <div className="flex justify-between items-start mb-2 pl-2 gap-2">
                                      <div className="min-w-0 pr-2 space-y-1.5">
                                        <h4 className="text-base font-bold text-purple-950 leading-tight">
                                          {evt.eventName}
                                        </h4>
                                        {(evt.startTime || evt.endTime) && (
                                          <div className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-extrabold bg-purple-50 text-purple-950 px-2.5 py-1 rounded-lg border border-purple-200/90 tabular-nums">
                                            <Clock size={14} className="text-purple-600 stroke-[2.5] shrink-0" />
                                            <span>{formatTimeRange12h(evt.startTime, evt.endTime)}</span>
                                          </div>
                                        )}
                                      </div>
                                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                                        <div className="flex items-center text-[10px] sm:text-xs font-bold bg-purple-50 text-purple-900 px-2.5 py-1 rounded-lg border border-purple-200 gap-1.5 shrink-0">
                                          <span className="w-1.5 h-1.5 rounded-full bg-purple-600"></span>
                                          <span>Reunión</span>
                                        </div>
                                      </div>
                                    </div>
                                    
                                    <p className="text-sm text-slate-500 mb-4 pl-2 font-medium">
                                      {evt.clientName ? `Con: ${evt.clientName}` : (evt.notes ? evt.notes : 'Reunión de coordinación')}
                                    </p>
                                    
                                    <div className="flex flex-wrap items-center gap-4 pl-2 pt-3.5 border-t border-slate-50 text-xs font-medium text-slate-500">
                                      <div className="flex items-center gap-1.5">
                                        <MapPin size={14} className="text-purple-400" />
                                        <span style={{ color: room ? room.dotColor : '#7E22CE' }}>
                                          {room ? room.name : 'Virtual / Sin salón'}
                                        </span>
                                      </div>
                                      {evt.attendees && (
                                        <div className="flex items-center gap-1.5">
                                          <Users size={14} className="text-slate-400" />
                                          <span>{evt.attendees} pers</span>
                                        </div>
                                      )}
                                      <div className="flex items-center gap-1.5 ml-auto">
                                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: getEventCreatorColor(evt, '#8B5CF6') }} title={evt.createdBy_Name}></span>
                                        <span className="text-[10px] uppercase text-slate-400">{getEventCreatorFirstName(evt)}</span>
                                      </div>
                                    </div>
                                  </motion.div>
                                );
                              }

                              return (
                                <motion.div 
                                  key={evt.id}
                                  onClick={() => {
                                    setEditingEvent(evt);
                                    setIsModalOpen(true);
                                  }}
                                  initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -50, scale: 0.95, transition: { duration: 0.2 } }}
                                  transition={{ delay: idx * 0.05 }}
                                  className="group bg-white border border-slate-100 hover:border-brand-blue/20 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all cursor-pointer relative overflow-hidden"
                                >
                                  <div className="absolute top-0 left-0 bottom-0 w-1.5" style={{ backgroundColor: getEventCreatorColor(evt, '#182865') }} />
                                  
                                  <div className="flex justify-between items-start mb-2 pl-2 gap-2">
                                    <div className="min-w-0 pr-2 space-y-1.5">
                                      <h4 className="text-base font-bold text-brand-blue leading-tight">
                                        {evt.eventName}
                                      </h4>
                                      {(evt.startTime || evt.endTime) && (
                                        <div className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-extrabold bg-orange-50/95 text-[#182865] px-2.5 py-1 rounded-lg border border-orange-200/90 tabular-nums shadow-2xs">
                                          <Clock size={14} className="text-[#FF9305] stroke-[2.5] shrink-0" />
                                          <span>{formatTimeRange12h(evt.startTime, evt.endTime)}</span>
                                        </div>
                                      )}
                                    </div>
                                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                                      {evt.reservationStatus === 'Pre-reserva' && (
                                        <div className="flex items-center text-[10px] sm:text-xs font-bold bg-amber-50 text-amber-900 px-2 py-0.5 rounded-lg border border-amber-300/80 gap-1.5 shrink-0">
                                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                          <span>Pre-reserva</span>
                                        </div>
                                      )}
                                      {evt.isRescheduled && (
                                        <div className="flex items-center text-[10px] sm:text-xs font-bold bg-amber-50 text-amber-800 px-2 py-0.5 rounded-lg border border-amber-200/80 gap-1 shrink-0" title={evt.originalDate ? `Fecha original: ${evt.originalDate}` : 'Evento reprogramado'}>
                                          <RotateCcw size={11} className="text-amber-600 shrink-0" />
                                          <span>🔄 Reprogramada</span>
                                        </div>
                                      )}
                                      {paymentBadge}
                                    </div>
                                  </div>
                                  
                                  <p className="text-sm text-slate-500 mb-4 pl-2 font-medium">{evt.clientName}</p>
                                  
                                  <div className="flex flex-wrap items-center gap-4 pl-2 pt-4 border-t border-slate-50 text-xs font-medium text-slate-500">
                                    <div className="flex items-center gap-1.5">
                                      <MapPin size={14} className="text-slate-400" />
                                      <span style={{ color: room?.dotColor }}>{room?.name}</span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <Users size={14} className="text-slate-400" />
                                      <span>{evt.attendees} pers</span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <Tag size={14} className="text-slate-400" />
                                      <span>{evt.type}</span>
                                    </div>
                                    <div className="flex items-center gap-1.5 ml-auto">
                                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: getEventCreatorColor(evt, '#182865') }} title={evt.createdBy_Name}></span>
                                      <span className="text-[10px] uppercase text-slate-400">{getEventCreatorFirstName(evt, '')}</span>
                                    </div>
                                  </div>
                                </motion.div>
                              );
                            })}
                          </div>
                        )}
                      </AnimatePresence>
                    </div>
                  </motion.div>
                ) : activeMenu === 'metrics' && canAccessMetrics ? (
                  <motion.div 
                    key="metrics"
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -15 }}
                    transition={{ duration: 0.25, ease: "easeInOut" }}
                    className="w-full px-4 md:px-0"
                  >
                    <MetricsDashboard
                      events={events}
                      currentUserEmail={user?.email}
                      usersProfile={usersProfile}
                      isDemoMode={isDemoSession}
                    />
                  </motion.div>
                ) : activeMenu === 'documents' && canAccessQuotes ? (
                  <motion.div
                    key="documents"
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -15 }}
                    transition={{ duration: 0.25, ease: "easeInOut" }}
                    className="w-full px-4 md:px-0"
                  >
                    <DocumentsModule
                      user={user}
                      userDisplayName={currentDisplayName}
                      events={events}
                      onStartReservationFromQuote={(prefill, markConvertedCallback) => {
                        setQuoteReservationDraft({
                          prefill,
                          markConverted: markConvertedCallback,
                        });
                        setEditingEvent(null);
                        setInitialItemType('reserva');
                        setIsModalOpen(true);
                      }}
                    />
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <div className="mobile-bottom-nav">
        <button 
          onClick={() => setActiveMenu('agenda')}
          className={`flex flex-col items-center gap-1 py-1 flex-1 ${activeMenu === 'agenda' ? 'text-brand-blue' : 'text-slate-400'}`}
        >
          <CalendarIcon size={24} className={activeMenu === 'agenda' ? 'fill-brand-blue/10' : ''} />
          <span className="text-[10px] font-semibold">Agenda</span>
        </button>
        
        <div className="mobile-fab-wrapper flex-1">
          <button 
            onClick={() => {
              setIsSelectorOpen(true);
            }}
            className="mobile-fab w-14 h-14 bg-brand-orange text-white rounded-full flex items-center justify-center shadow-lg shadow-orange-500/30 border-[6px] border-white hover:scale-105 transition-transform cursor-pointer"
          >
            <Plus size={24} />
          </button>
        </div>

        {canAccessMetrics ? (
          <button 
            onClick={() => setActiveMenu('metrics')}
            className={`flex flex-col items-center gap-1 py-1 flex-1 ${activeMenu === 'metrics' ? 'text-brand-blue' : 'text-slate-400'}`}
          >
            <PieChart size={24} className={activeMenu === 'metrics' ? 'fill-brand-blue/10' : ''} />
            <span className="text-[10px] font-semibold">Métricas</span>
          </button>
        ) : (
          <button 
            onClick={() => setIsProfileModalOpen(true)}
            className="flex flex-col items-center gap-1 py-1 flex-1 text-slate-400 hover:text-brand-blue transition-colors cursor-pointer"
          >
            <UserIcon size={24} />
            <span className="text-[10px] font-semibold">Mi Perfil</span>
          </button>
        )}
      </div>
      
      {/* 4. Edit Profile Modal (disabled in demo session) */}
      {!isDemoSession && isProfileModalOpen && (
        <UserProfileModal onClose={() => setIsProfileModalOpen(false)} />
      )}

    </div>
    </div>
  );

  if (isDemoSession && demoDb && demoAuth && demoProjectId) {
    return (
      <DemoRuntimeProvider
        value={{
          isDemo: true,
          role: 'demo',
          db: demoDb,
          auth: demoAuth,
          displayName: DEMO_DISPLAY_NAME,
          projectId: demoProjectId,
        }}
      >
        {appTree}
      </DemoRuntimeProvider>
    );
  }

  return appTree;
}

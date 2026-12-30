import React, { createContext, useContext } from 'react';
import { Auth } from 'firebase/auth';
import { Firestore } from 'firebase/firestore';
import { DEMO_DISPLAY_NAME, DEMO_ROLE } from '../config/demoConfig';

export interface DemoRuntimeValue {
  isDemo: true;
  role: typeof DEMO_ROLE;
  db: Firestore;
  auth: Auth;
  displayName: string;
  projectId: string;
}

const DemoRuntimeContext = createContext<DemoRuntimeValue | null>(null);

export function DemoRuntimeProvider({
  value,
  children,
}: {
  value: DemoRuntimeValue;
  children: React.ReactNode;
}) {
  return (
    <DemoRuntimeContext.Provider value={{ ...value, displayName: value.displayName || DEMO_DISPLAY_NAME }}>
      {children}
    </DemoRuntimeContext.Provider>
  );
}

/**
 * Devuelve null en la sesión real de producción (comportamiento sin cambios).
 * Solo devuelve la instancia aislada de demo cuando el usuario inició sesión
 * en el proyecto Firebase independiente de demostración.
 */
export function useDemoRuntime(): DemoRuntimeValue | null {
  return useContext(DemoRuntimeContext);
}

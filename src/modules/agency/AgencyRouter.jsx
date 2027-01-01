import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import AgencyLayout from './AgencyLayout';
import AgencyLoginPage from './pages/AgencyLoginPage';
import AgencyDashboardPage from './pages/AgencyDashboardPage';
import AgencyDispatchPage from './pages/AgencyDispatchPage';
import AgencyDriversPage from './pages/AgencyDriversPage';
import AgencyTariffsPage from './pages/AgencyTariffsPage';
import AgencyReportsPage from './pages/AgencyReportsPage';
import AgencyCoveragePage from './pages/AgencyCoveragePage';
import AgencyFinancePage from './pages/AgencyFinancePage';
import AgencyCommunicationPage from './pages/AgencyCommunicationPage';
import AgencyDriverInboxPage from './pages/AgencyDriverInboxPage';
import AgencyTicketAuditPage from './pages/AgencyTicketAuditPage';
import { getAgencySession, clearAgencySession, fetchAgencyById } from './services/agencyService';
import { supabase } from '../../supabaseClient';

export default function AgencyRouter() {
  const [session, setSession] = useState(() => getAgencySession());
  const [agency, setAgency] = useState(null);
  const [loading, setLoading] = useState(Boolean(getAgencySession()?.agencyId));

  useEffect(() => {
    const loadAgency = async () => {
      if (!session?.agencyId) {
        setAgency(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        // Verificación estricta: debe existir sesión válida de Supabase Auth
        const { data: authData } = await supabase.auth.getUser();
        const authUser = authData?.user;
        if (!authUser) {
          clearAgencySession();
          setSession(null);
          setAgency(null);
          return;
        }

        const { data: agencyUser } = await supabase
          .from('delivery_agency_users')
          .select('id, agency_id, is_active')
          .eq('agency_id', session.agencyId)
          .ilike('email', authUser.email || '')
          .eq('is_active', true)
          .maybeSingle();

        if (!agencyUser) {
          clearAgencySession();
          setSession(null);
          setAgency(null);
          return;
        }

        const data = await fetchAgencyById(session.agencyId);
        if (!data || data.is_active === false) {
          clearAgencySession();
          setSession(null);
          setAgency(null);
        } else {
          setAgency(data);
        }
      } catch (e) {
        console.error('Error cargando agencia:', e);
      } finally {
        setLoading(false);
      }
    };
    loadAgency();
  }, [session?.agencyId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0D1117] text-[#E6EDF3] flex flex-col items-center justify-center gap-3">
        <Loader2 size={32} className="animate-spin text-[#2F81F7]" />
        <p className="text-xs font-bold uppercase tracking-widest text-[#9DA7B3]">
          Cargando portal de agencia...
        </p>
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="login"
        element={
          <AgencyLoginPage
            onLoginSuccess={(nextSession, nextAgency) => {
              setSession(nextSession);
              setAgency(nextAgency);
            }}
          />
        }
      />

      {!session || !agency ? (
        <Route path="*" element={<Navigate to="/agencia/login" replace />} />
      ) : (
        <Route
          element={
            <AgencyLayout
              agency={agency}
              sessionUser={session.user}
              onLogout={() => {
                setSession(null);
                setAgency(null);
              }}
            />
          }
        >
          <Route index element={<Navigate to="/agencia/dashboard" replace />} />
          <Route path="dashboard" element={<AgencyDashboardPage />} />
          <Route path="despacho" element={<AgencyDispatchPage />} />
          <Route path="flota" element={<AgencyDriversPage />} />
          <Route path="tarifas" element={<AgencyTariffsPage onAgencyUpdated={setAgency} />} />
          <Route path="reportes" element={<AgencyReportsPage onAgencyUpdated={setAgency} />} />
          <Route path="finanzas" element={<AgencyFinancePage onAgencyUpdated={setAgency} />} />
          <Route path="comunicacion" element={<AgencyCommunicationPage onAgencyUpdated={setAgency} />} />
          <Route path="mensajes" element={<AgencyDriverInboxPage />} />
          <Route path="auditoria" element={<AgencyTicketAuditPage />} />
          <Route path="alcance" element={<AgencyCoveragePage onAgencyUpdated={setAgency} />} />
          <Route path="*" element={<Navigate to="/agencia/dashboard" replace />} />
        </Route>
      )}
    </Routes>
  );
}


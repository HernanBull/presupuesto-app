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
import AgencyTeamPage from './pages/AgencyTeamPage';
import AgencyInviteAccessPage from './pages/AgencyInviteAccessPage';
import { getAgencySession, setAgencySession, clearAgencySession, fetchAgencyById } from './services/agencyService';
import { hasAgencyPermission, getDefaultRouteForRole } from './services/agencyRoles';
import { supabase } from '../../supabaseClient';

function RequireAgencyModule({ sessionUser, moduleKey, children }) {
  if (!hasAgencyPermission(sessionUser, moduleKey)) {
    const fallback = getDefaultRouteForRole(sessionUser?.role || 'owner', sessionUser?.permissions);
    return <Navigate to={fallback} replace />;
  }
  return children;
}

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

        let agencyUser = null;
        const withPerms = await supabase
          .from('delivery_agency_users')
          .select('id, agency_id, email, full_name, role, permissions, is_active')
          .eq('agency_id', session.agencyId)
          .ilike('email', authUser.email || '')
          .eq('is_active', true)
          .maybeSingle();

        if (withPerms.error) {
          const fallback = await supabase
            .from('delivery_agency_users')
            .select('id, agency_id, email, full_name, role, is_active')
            .eq('agency_id', session.agencyId)
            .ilike('email', authUser.email || '')
            .eq('is_active', true)
            .maybeSingle();
          agencyUser = fallback.data;
        } else {
          agencyUser = withPerms.data;
        }

        if (!agencyUser) {
          clearAgencySession();
          setSession(null);
          setAgency(null);
          return;
        }

        // Sincronizar rol y permisos vivos desde DB (evita confiar en localStorage desactualizado)
        const syncedRole = agencyUser.role || 'owner';
        const syncedPerms = agencyUser.permissions || null;
        const prevUser = session.user || {};
        if (
          prevUser.role !== syncedRole ||
          JSON.stringify(prevUser.permissions || null) !== JSON.stringify(syncedPerms) ||
          prevUser.full_name !== agencyUser.full_name
        ) {
          const nextSession = {
            ...session,
            user: {
              id: agencyUser.id,
              email: agencyUser.email,
              full_name: agencyUser.full_name,
              role: syncedRole,
              permissions: syncedPerms
            }
          };
          setAgencySession(nextSession);
          setSession(nextSession);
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

      <Route
        path="acceso"
        element={
          <AgencyInviteAccessPage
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
          <Route
            index
            element={
              <Navigate
                to={getDefaultRouteForRole(session.user?.role || 'owner', session.user?.permissions)}
                replace
              />
            }
          />
          <Route path="dashboard" element={<RequireAgencyModule sessionUser={session.user} moduleKey="dashboard"><AgencyDashboardPage /></RequireAgencyModule>} />
          <Route path="despacho" element={<RequireAgencyModule sessionUser={session.user} moduleKey="despacho"><AgencyDispatchPage /></RequireAgencyModule>} />
          <Route path="flota" element={<RequireAgencyModule sessionUser={session.user} moduleKey="flota"><AgencyDriversPage /></RequireAgencyModule>} />
          <Route path="tarifas" element={<RequireAgencyModule sessionUser={session.user} moduleKey="tarifas"><AgencyTariffsPage onAgencyUpdated={setAgency} /></RequireAgencyModule>} />
          <Route path="reportes" element={<RequireAgencyModule sessionUser={session.user} moduleKey="reportes"><AgencyReportsPage onAgencyUpdated={setAgency} /></RequireAgencyModule>} />
          <Route path="finanzas" element={<RequireAgencyModule sessionUser={session.user} moduleKey="finanzas"><AgencyFinancePage onAgencyUpdated={setAgency} /></RequireAgencyModule>} />
          <Route path="comunicacion" element={<RequireAgencyModule sessionUser={session.user} moduleKey="comunicacion"><AgencyCommunicationPage onAgencyUpdated={setAgency} /></RequireAgencyModule>} />
          <Route path="mensajes" element={<RequireAgencyModule sessionUser={session.user} moduleKey="mensajes"><AgencyDriverInboxPage /></RequireAgencyModule>} />
          <Route path="auditoria" element={<RequireAgencyModule sessionUser={session.user} moduleKey="auditoria"><AgencyTicketAuditPage /></RequireAgencyModule>} />
          <Route path="alcance" element={<RequireAgencyModule sessionUser={session.user} moduleKey="alcance"><AgencyCoveragePage onAgencyUpdated={setAgency} /></RequireAgencyModule>} />
          <Route path="equipo" element={<RequireAgencyModule sessionUser={session.user} moduleKey="equipo"><AgencyTeamPage /></RequireAgencyModule>} />
          <Route
            path="*"
            element={
              <Navigate
                to={getDefaultRouteForRole(session.user?.role || 'owner', session.user?.permissions)}
                replace
              />
            }
          />
        </Route>
      )}
    </Routes>
  );
}


import React, { useState } from 'react';
import { Building2, Truck, Crown, Bot, Lock } from 'lucide-react';
import DeliveryAgenciesManager from './DeliveryAgenciesManager';
import DeliveryFleetDashboard from './DeliveryFleetDashboard';
import AgencySuperuserManager from './AgencySuperuserManager';
import AgencyAccessManager from './AgencyAccessManager';
import BotControlPanel from './BotControlPanel';

const SUB_TABS = [
  { id: 'agencies', label: 'Agencias', fullLabel: 'Agencias & Grupos', icon: Building2 },
  { id: 'access', label: 'Accesos Web', fullLabel: 'Accesos Web', icon: Lock },
  { id: 'fleet', label: 'Flota', fullLabel: 'Flota & Viajes', icon: Truck },
  { id: 'superusers', label: 'Directivos', fullLabel: 'Presidentes & Directivos', icon: Crown },
  { id: 'bot', label: 'Bot & Logs', fullLabel: 'Bot & Logs', icon: Bot }
];

export default function DeliveryHub() {
  const [subTab, setSubTab] = useState('agencies');
  const [agencies, setAgencies] = useState([]);

  return (
    <div className="space-y-4 sm:space-y-6 max-w-7xl mx-auto w-full">
      {/* Encabezado unificado neutral y responsive */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-xs">
        <div>
          <h2 className="text-base sm:text-xl font-black text-slate-900 uppercase tracking-wide">
            Centro Unificado de <span className="text-blue-600">Delivery</span>
          </h2>
          <p className="text-slate-600 text-xs sm:text-sm mt-0.5">
            Gestiona agencias aliadas, grupos de Telegram, repartidores, directivos y bot desde un solo lugar.
          </p>
        </div>

        {/* Sub-pestañas: grid 2x2 táctil en móvil, fila en escritorio */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 bg-slate-100 border border-slate-200 p-1 rounded-2xl">
          {SUB_TABS.map(({ id, label, fullLabel, icon: Icon }) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3 py-2.5 sm:py-2 rounded-xl text-[11px] font-bold uppercase tracking-wide flex items-center justify-center sm:justify-start gap-2 whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <Icon size={14} className="shrink-0" />
                <span className="sm:hidden">{label}</span>
                <span className="hidden sm:inline">{fullLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Contenido único por sub-pestaña */}
      {subTab === 'agencies' && (
        <DeliveryAgenciesManager onAgenciesChange={setAgencies} />
      )}
      {subTab === 'access' && (
        <AgencyAccessManager agenciesProp={agencies.length > 0 ? agencies : null} />
      )}
      {subTab === 'fleet' && (
        <DeliveryFleetDashboard agenciesProp={agencies.length > 0 ? agencies : null} />
      )}
      {subTab === 'superusers' && (
        <AgencySuperuserManager agenciesProp={agencies.length > 0 ? agencies : null} />
      )}
      {subTab === 'bot' && (
        <BotControlPanel />
      )}
    </div>
  );
}

import React, { useState } from 'react';
import { Building2, Truck, Crown, Bot } from 'lucide-react';
import DeliveryAgenciesManager from './DeliveryAgenciesManager';
import DeliveryFleetDashboard from './DeliveryFleetDashboard';
import AgencySuperuserManager from './AgencySuperuserManager';
import BotControlPanel from './BotControlPanel';

const SUB_TABS = [
  { id: 'agencies', label: 'Agencias & Grupos', icon: Building2 },
  { id: 'fleet', label: 'Flota & Viajes', icon: Truck },
  { id: 'superusers', label: 'Presidentes & Directivos', icon: Crown },
  { id: 'bot', label: 'Bot & Logs', icon: Bot }
];

export default function DeliveryHub() {
  const [subTab, setSubTab] = useState('agencies');
  const [agencies, setAgencies] = useState([]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto w-full">
      {/* Encabezado unificado */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-zinc-900 border border-white/5 rounded-3xl p-5 sm:p-6">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-white uppercase tracking-wider">
            Centro Unificado de Delivery — AxonMarket
          </h2>
          <p className="text-zinc-400 text-xs sm:text-sm mt-0.5">
            Gestiona todas tus agencias aliadas, grupos de Telegram, repartidores, directivos y bot desde un solo lugar.
          </p>
        </div>

        {/* Sub-pestañas sin duplicados */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0 scrollbar-hide">
          {SUB_TABS.map(({ id, label, icon: Icon }) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3.5 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer border ${
                  active
                    ? 'bg-red-600 text-white border-red-500 shadow-[0_0_20px_rgba(220,38,38,0.25)]'
                    : 'bg-zinc-950 text-zinc-400 border-white/5 hover:text-white hover:border-white/15'
                }`}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Contenido único por sub-pestaña */}
      {subTab === 'agencies' && (
        <DeliveryAgenciesManager onAgenciesChange={setAgencies} />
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


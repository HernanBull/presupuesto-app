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
      {/* Encabezado unificado (estilo limpio AxonMarket) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-[#E5E7EB] rounded-3xl p-5 sm:p-6 shadow-xs">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-[#111111] uppercase tracking-wider">
            Centro Unificado de <span className="text-[#E53935]">Delivery</span>
          </h2>
          <p className="text-[#555555] text-xs sm:text-sm mt-0.5">
            Gestiona todas tus agencias aliadas, grupos de Telegram, repartidores, directivos y bot desde un solo lugar.
          </p>
        </div>

        {/* Sub-pestañas sin duplicados */}
        <div className="flex flex-wrap items-center gap-1.5 bg-[#F3F4F6] border border-[#E5E7EB] p-1 rounded-2xl">
          {SUB_TABS.map(({ id, label, icon: Icon }) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3.5 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-[#E53935] text-white shadow-xs'
                    : 'text-[#555555] hover:bg-white hover:text-[#111111]'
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

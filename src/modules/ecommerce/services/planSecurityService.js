// src/modules/ecommerce/services/planSecurityService.js
// Modelo gratuito para comercios: sin bloqueo por períodos de prueba ni planes mensuales.

export const VIP_TRIAL_DURATION_DAYS = 0;

/**
 * Evalúa el estado operativo de un workspace.
 * El acceso para comercios es gratuito (facturación únicamente por pedidos entregados).
 */
export const checkMerchantPlanStatus = (workspace) => {
  if (!workspace) {
    return {
      isExpired: false,
      isTrial: false,
      isVipActive: false,
      isPendingVerification: false,
      daysLeft: 999,
      status: 'Desconocido',
      reason: 'no_workspace'
    };
  }

  return {
    isExpired: false,
    isTrial: false,
    isVipActive: true,
    isPendingVerification: false,
    daysLeft: 999,
    status: 'Activo',
    reason: 'free_per_order'
  };
};

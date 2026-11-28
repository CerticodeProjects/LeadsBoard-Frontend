import client from './client';

// ═══════════════════════════════════════════════════════════
//  Admin Tier API — /api/v1/admin/tiers
//  Requires: authenticated Sanctum user with role === 'admin'
// ═══════════════════════════════════════════════════════════

/**
 * GET /admin/tiers — List all tiers with scopes, quotas, and counts.
 * @returns {{ data: Tier[], meta: { total: number } }}
 */
export const getTiers = async () => {
  const { data } = await client.get('/admin/tiers');
  return data;
};

/**
 * GET /admin/tiers/{id} — Get a single tier by ID.
 * @param {number|string} id
 * @returns {{ data: Tier }}
 */
export const getTier = async (id) => {
  const { data } = await client.get(`/admin/tiers/${id}`);
  return data;
};

/**
 * POST /admin/tiers — Create a new tier.
 * @param {object} payload
 * @returns {{ data: Tier }}
 */
export const createTier = async (payload) => {
  const { data } = await client.post('/admin/tiers', payload);
  return data;
};

/**
 * PUT /admin/tiers/{id} — Update an existing tier.
 * @param {number|string} id
 * @param {object} payload
 * @returns {{ data: Tier }}
 */
export const updateTier = async (id, payload) => {
  const { data } = await client.put(`/admin/tiers/${id}`, payload);
  return data;
};

/**
 * DELETE /admin/tiers/{id} — Delete a tier (fails if subscriptions or keys exist).
 * @param {number|string} id
 * @returns {{ success: boolean, message: string }}
 */
export const deleteTier = async (id) => {
  const { data } = await client.delete(`/admin/tiers/${id}`);
  return data;
};

import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Layers, Plus, Trash2, Edit2, X, AlertTriangle, Check,
  Zap, Key, Users, Shield, Database, ChevronDown, ChevronUp,
  Lock, Globe, RefreshCw, CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import * as tiersApi from '../api/tiers';
import Button from '../components/ui/Button';
import { useAuth } from '../contexts/AuthContext';
import styles from './TiersPage.module.css';

// ── All known scopes (must stay in sync with backend seeds) ──
const ALL_SCOPES = [
  { value: 'leads:read',    label: 'Leads Read',    resource: 'leads' },
  { value: 'leads:write',   label: 'Leads Write',   resource: 'leads' },
  { value: 'leads:delete',  label: 'Leads Delete',  resource: 'leads' },
  { value: 'leads:export',  label: 'Leads Export',  resource: 'leads' },
  { value: 'leads:import',  label: 'Leads Import',  resource: 'leads' },
  { value: 'tags:read',     label: 'Tags Read',     resource: 'tags' },
  { value: 'tags:write',    label: 'Tags Write',    resource: 'tags' },
  { value: 'tags:delete',   label: 'Tags Delete',   resource: 'tags' },
  { value: 'stats:read',    label: 'Stats Read',    resource: 'stats' },
  { value: 'webhooks:post', label: 'Webhooks Post', resource: 'webhooks' },
];

const RESOURCE_COLORS = {
  leads:    { bg: 'var(--primary-container)',   fg: 'var(--on-primary-container)' },
  tags:     { bg: 'var(--tertiary-container)',  fg: 'var(--on-tertiary-container)' },
  stats:    { bg: 'var(--secondary-container)', fg: 'var(--on-secondary-container)' },
  webhooks: { bg: '#ede9fe',                    fg: '#5b21b6' },
};

const TIER_BADGE_STYLES = {
  free:       { bg: 'var(--surface-container-high)', fg: 'var(--on-surface-variant)' },
  pro:        { bg: 'var(--tertiary-container)',      fg: 'var(--on-tertiary-container)' },
  enterprise: { bg: '#ede9fe',                        fg: '#5b21b6' },
  developer:  { bg: 'var(--primary-container)',       fg: 'var(--on-primary-container)' },
};

function getTierStyle(slug) {
  return TIER_BADGE_STYLES[slug] || { bg: 'var(--surface-container-high)', fg: 'var(--on-surface-variant)' };
}

function ScopeChip({ scope }) {
  const resource = scope?.split(':')[0] ?? 'leads';
  const colors   = RESOURCE_COLORS[resource] || RESOURCE_COLORS.leads;
  return (
    <span
      className={styles.scopeChip}
      style={{ '--chip-bg': colors.bg, '--chip-fg': colors.fg }}
    >
      {scope}
    </span>
  );
}

// ═══════════════════════════════════════════════
//  Main Tiers Page (Admin-only)
// ═══════════════════════════════════════════════

export default function TiersPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingTier, setEditingTier] = useState(null);
  const [expandedId, setExpandedId] = useState(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'tiers'],
    queryFn: tiersApi.getTiers,
    retry: false,
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => tiersApi.deleteTier(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'tiers'] });
      toast.success('Tier deleted successfully');
    },
    onError: (err) => {
      const msg = err.response?.data?.message || 'Failed to delete tier';
      toast.error(msg);
    },
  });

  const tiers = data?.data || [];
  const totalSubscriptions = tiers.reduce((s, t) => s + (t.subscriptions_count ?? 0), 0);
  const totalApiKeys = tiers.reduce((s, t) => s + (t.api_keys_count ?? 0), 0);

  const handleDelete = (tier) => {
    if (tier.subscriptions_count > 0 || tier.api_keys_count > 0) {
      toast.error(`Cannot delete "${tier.name}" — it has active users or API keys.`);
      return;
    }
    if (window.confirm(`Delete tier "${tier.name}"? This cannot be undone.`)) {
      deleteMutation.mutate(tier.id);
    }
  };

  if (!user || user.role !== 'admin') {
    return (
      <div className={styles.page}>
        <div className={styles.forbidden}>
          <Lock size={40} />
          <h2>Admin Access Required</h2>
          <p>You need administrator privileges to manage subscription tiers.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {/* Header */}
      <header className={styles.pageHeader}>
        <div className={styles.headerContent}>
          <div className={styles.headerIcon}>
            <Layers size={24} />
          </div>
          <div>
            <h1 className={styles.pageTitle}>Subscription Tiers</h1>
            <p className={styles.pageSubtitle}>Manage API rate limits, quotas, scopes, and customer plan tiers</p>
          </div>
        </div>
        <Button onClick={() => setShowCreateModal(true)}>
          <Plus size={16} />
          New Tier
        </Button>
      </header>

      {/* Summary cards */}
      {!isLoading && (
        <div className={styles.statsGrid}>
          <div className={styles.statCard}>
            <div className={styles.statIcon}><Layers size={20} /></div>
            <div className={styles.statBody}>
              <div className={styles.statValue}>{tiers.length}</div>
              <div className={styles.statLabel}>Total Tiers</div>
            </div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statIcon}><Users size={20} /></div>
            <div className={styles.statBody}>
              <div className={styles.statValue}>{totalSubscriptions}</div>
              <div className={styles.statLabel}>Total Subscriptions</div>
            </div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statIcon}><Key size={20} /></div>
            <div className={styles.statBody}>
              <div className={styles.statValue}>{totalApiKeys}</div>
              <div className={styles.statLabel}>API Keys Governed</div>
            </div>
          </div>
        </div>
      )}

      {/* Tiers list */}
      {isLoading ? (
        <div className={styles.loading}>Loading tiers…</div>
      ) : error ? (
        <div className={styles.errorState}>
          <AlertTriangle size={32} />
          <p>{error.response?.data?.message || 'Failed to load tiers'}</p>
        </div>
      ) : tiers.length === 0 ? (
        <div className={styles.emptyState}>
          <Layers size={40} />
          <h3>No Tiers Found</h3>
          <p>Create your first subscription tier to get started.</p>
          <Button onClick={() => setShowCreateModal(true)}>
            <Plus size={16} /> Create First Tier
          </Button>
        </div>
      ) : (
        <div className={styles.tiersList}>
          {tiers.map((tier) => (
            <TierCard
              key={tier.id}
              tier={tier}
              expanded={expandedId === tier.id}
              onToggleExpand={() => setExpandedId(expandedId === tier.id ? null : tier.id)}
              onEdit={() => setEditingTier(tier)}
              onDelete={() => handleDelete(tier)}
            />
          ))}
        </div>
      )}

      {/* Modals */}
      {showCreateModal && (
        <TierModal
          mode="create"
          onClose={() => setShowCreateModal(false)}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ['admin', 'tiers'] });
            setShowCreateModal(false);
          }}
        />
      )}

      {editingTier && (
        <TierModal
          mode="edit"
          tier={editingTier}
          onClose={() => setEditingTier(null)}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ['admin', 'tiers'] });
            setEditingTier(null);
          }}
        />
      )}
    </div>
  );
}

// ── Tier Card ──

function TierCard({ tier, expanded, onToggleExpand, onEdit, onDelete }) {
  const tierStyle = getTierStyle(tier.slug);

  return (
    <div className={styles.tierCard}>
      <div className={styles.tierCardHeader} onClick={onToggleExpand}>
        <div className={styles.tierCardLeft}>
          <div className={styles.tierCardTitle}>
            <span
              className={styles.tierBadge}
              style={{ '--tier-bg': tierStyle.bg, '--tier-fg': tierStyle.fg }}
            >
              {tier.slug}
            </span>
            <span className={styles.tierName}>{tier.name}</span>
          </div>
          <div className={styles.tierCardMeta}>
            <span className={styles.metaStat}><Zap size={12} /> {tier.rate_limit_per_minute}/min</span>
            <span className={styles.metaStat}><Database size={12} /> {tier.daily_request_limit === 0 ? 'Unlimited' : `${(tier.daily_request_limit ?? 0).toLocaleString()}/day`}</span>
            <span className={styles.metaStat}><Key size={12} /> {tier.max_keys} keys max</span>
            <span className={styles.metaStat}><Users size={12} /> {tier.subscriptions_count ?? 0} subscribers</span>
          </div>
        </div>
        <div className={styles.tierCardRight}>
          <div className={styles.tierCapabilities}>
            {tier.can_export && <span className={styles.capBadge} title="Export enabled"><Check size={11} /> Export</span>}
            {tier.can_bulk_operations && <span className={styles.capBadge} title="Bulk ops enabled"><Check size={11} /> Bulk Ops</span>}
          </div>
          <span className={styles.scopeCount}><Shield size={13} /> {tier.scopes?.length ?? 0} scopes</span>
          {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </div>
      </div>

      {expanded && (
        <div className={styles.tierCardBody}>
          {/* Scopes */}
          <div className={styles.detailSection}>
            <h4 className={styles.detailLabel}>Allowed Scopes</h4>
            <div className={styles.scopesRow}>
              {tier.scopes?.length > 0
                ? tier.scopes.map(s => <ScopeChip key={s} scope={s} />)
                : <span className={styles.noScopes}>No scopes assigned</span>
              }
            </div>
          </div>

          {/* Field restrictions */}
          {tier.field_restrictions?.length > 0 && (
            <div className={styles.detailSection}>
              <h4 className={styles.detailLabel}>Field Restrictions</h4>
              <div className={styles.restrictionsList}>
                {tier.field_restrictions.map((r, i) => (
                  <span key={i} className={styles.restrictionChip}>
                    <Lock size={10} /> {r.resource}.{r.field_name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Detail grid */}
          <div className={styles.detailGrid}>
            <div className={styles.detailItem}>
              <span className={styles.detailItemLabel}>Slug</span>
              <code className={styles.detailItemValue}>{tier.slug}</code>
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailItemLabel}>API Keys Governed</span>
              <span className={styles.detailItemValue}>{tier.api_keys_count ?? 0}</span>
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailItemLabel}>Can Export</span>
              <span className={styles.detailItemValue}>{tier.can_export ? 'Yes' : 'No'}</span>
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailItemLabel}>Bulk Operations</span>
              <span className={styles.detailItemValue}>{tier.can_bulk_operations ? 'Yes' : 'No'}</span>
            </div>
          </div>

          {/* Actions */}
          <div className={styles.tierActions}>
            <button className={`${styles.actionBtn} ${styles.actionEdit}`} onClick={onEdit}>
              <Edit2 size={14} /> Edit Tier
            </button>
            <button
              className={`${styles.actionBtn} ${styles.actionDelete}`}
              onClick={onDelete}
              disabled={tier.subscriptions_count > 0 || tier.api_keys_count > 0}
              title={
                tier.subscriptions_count > 0 || tier.api_keys_count > 0
                  ? 'Cannot delete tier with active subscriptions or API keys'
                  : 'Delete tier permanently'
              }
            >
              <Trash2 size={14} /> Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tier Modal (Create / Edit) ──

function TierModal({ mode, tier, onClose, onSaved }) {
  const isEdit = mode === 'edit';

  const [slug,              setSlug]              = useState(isEdit ? tier.slug : '');
  const [name,              setName]              = useState(isEdit ? tier.name : '');
  const [rateLimit,         setRateLimit]         = useState(isEdit ? (tier.rate_limit_per_minute ?? 60) : 60);
  const [dailyLimit,        setDailyLimit]        = useState(isEdit ? (tier.daily_request_limit ?? 1000) : 1000);
  const [maxKeys,           setMaxKeys]           = useState(isEdit ? (tier.max_keys ?? 3) : 3);
  const [canExport,         setCanExport]         = useState(isEdit ? !!tier.can_export : false);
  const [canBulkOps,        setCanBulkOps]        = useState(isEdit ? !!tier.can_bulk_operations : false);
  const [selectedScopes,    setSelectedScopes]    = useState(isEdit ? (tier.scopes || []) : []);
  const [submitting,        setSubmitting]        = useState(false);
  const [error,             setError]             = useState(null);

  // Group scopes by resource
  const groupedScopes = useMemo(() => {
    const groups = {};
    ALL_SCOPES.forEach(s => {
      if (!groups[s.resource]) groups[s.resource] = [];
      groups[s.resource].push(s);
    });
    return groups;
  }, []);

  const toggleScope = (scopeValue) => {
    setSelectedScopes(prev =>
      prev.includes(scopeValue) ? prev.filter(s => s !== scopeValue) : [...prev, scopeValue]
    );
  };

  const selectAll = () => setSelectedScopes(ALL_SCOPES.map(s => s.value));
  const clearAll  = () => setSelectedScopes([]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const payload = {
      slug: slug.trim().toLowerCase().replace(/\s+/g, '_'),
      name: name.trim(),
      rate_limit_per_minute: parseInt(rateLimit, 10),
      daily_request_limit: parseInt(dailyLimit, 10),
      max_keys: parseInt(maxKeys, 10),
      can_export: canExport,
      can_bulk_operations: canBulkOps,
      scopes: selectedScopes,
    };

    try {
      if (isEdit) {
        await tiersApi.updateTier(tier.id, payload);
        toast.success(`Tier "${payload.name}" updated`);
      } else {
        await tiersApi.createTier(payload);
        toast.success(`Tier "${payload.name}" created`);
      }
      onSaved();
    } catch (err) {
      const errData = err.response?.data;
      if (errData?.errors) {
        // Laravel validation error format
        const firstErr = Object.values(errData.errors)[0]?.[0];
        setError(firstErr || errData.message || 'Validation error');
      } else {
        setError(errData?.message || 'Failed to save tier');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h2>{isEdit ? `Edit Tier: ${tier.name}` : 'Create New Tier'}</h2>
          <button className={styles.modalClose} onClick={onClose}><X size={20} /></button>
        </div>

        <form onSubmit={handleSubmit} className={styles.modalBody}>
          {error && (
            <div className={styles.formError}>
              <AlertTriangle size={16} /> {error}
            </div>
          )}

          {/* Basic info */}
          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Tier Slug <span className={styles.formRequired}>*</span></label>
              <input
                className={styles.formInput}
                type="text"
                value={slug}
                onChange={e => setSlug(e.target.value)}
                placeholder="e.g., pro, starter, agency"
                required
                maxLength={50}
                disabled={isEdit} // slugs are immutable after creation
              />
              {isEdit && <span className={styles.formHint}>Slug cannot be changed after creation</span>}
            </div>
            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Display Name <span className={styles.formRequired}>*</span></label>
              <input
                className={styles.formInput}
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g., Pro Plan, Enterprise"
                required
                maxLength={100}
              />
            </div>
          </div>

          {/* Quotas */}
          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Rate Limit <span className={styles.formHint}>(req/min)</span></label>
              <input
                className={styles.formInput}
                type="number"
                value={rateLimit}
                onChange={e => setRateLimit(e.target.value)}
                min={1}
                required
              />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Daily Quota <span className={styles.formHint}>(0 = unlimited)</span></label>
              <input
                className={styles.formInput}
                type="number"
                value={dailyLimit}
                onChange={e => setDailyLimit(e.target.value)}
                min={0}
                required
              />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Max API Keys</label>
              <input
                className={styles.formInput}
                type="number"
                value={maxKeys}
                onChange={e => setMaxKeys(e.target.value)}
                min={1}
                required
              />
            </div>
          </div>

          {/* Capability flags */}
          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Capabilities</label>
            <div className={styles.flagsRow}>
              <label className={styles.flagToggle}>
                <input type="checkbox" checked={canExport} onChange={e => setCanExport(e.target.checked)} />
                <span>CSV Export</span>
              </label>
              <label className={styles.flagToggle}>
                <input type="checkbox" checked={canBulkOps} onChange={e => setCanBulkOps(e.target.checked)} />
                <span>Bulk Operations</span>
              </label>
            </div>
          </div>

          {/* Scopes */}
          <div className={styles.formGroup}>
            <div className={styles.scopesHeader}>
              <label className={styles.formLabel}>
                Allowed Scopes <span className={styles.formHint}>({selectedScopes.length} selected)</span>
              </label>
              <div className={styles.scopesMacros}>
                <button type="button" className={styles.macroBtn} onClick={selectAll}>All</button>
                <button type="button" className={styles.macroBtn} onClick={clearAll}>None</button>
              </div>
            </div>
            <div className={styles.scopesGrid}>
              {Object.entries(groupedScopes).map(([resource, scopes]) => (
                <div key={resource} className={styles.scopeGroup}>
                  <div
                    className={styles.scopeGroupLabel}
                    style={{ color: RESOURCE_COLORS[resource]?.fg || 'var(--on-surface-variant)' }}
                  >
                    {resource}
                  </div>
                  <div className={styles.scopeGroupItems}>
                    {scopes.map(scope => (
                      <label key={scope.value} className={styles.scopeCheckbox}>
                        <input
                          type="checkbox"
                          checked={selectedScopes.includes(scope.value)}
                          onChange={() => toggleScope(scope.value)}
                        />
                        <span>{scope.label.split(' ')[1]}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={styles.modalFooter}>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={submitting || !slug.trim() || !name.trim()}>
              {submitting ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Tier'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

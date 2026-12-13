import { initializeReceiptInbox } from './commercial-db-receipts.mjs';
import { installSubscriptionSchema } from './commercial-db-subscriptions.mjs';
import { verifyCommercialPersistence } from './commercial-db-persistence.mjs';
import { probeCommercialDatabase } from './commercial-db.mjs';

// CLI-only commercial startup. Keep the read-only HTTP factory free of DB startup imports.
// This preserves the existing configuration gates and never enables payments.
export function startCommercialInfrastructure(server) {
  if (process.env.LIVE_ETHEREUM_MODE === 'production') {
    import('./live-ethereum-runtime.mjs').then(({startLiveEthereumRuntime})=>startLiveEthereumRuntime(server)).catch(()=>console.warn(JSON.stringify({event:'live_ethereum_runtime_unavailable'})));
  }
  const nonceModeEnabled = process.env.NONCE_MAINTENANCE_MODE === 'sandbox';
  const nonceUrlPresent = Boolean(process.env.NONCE_MAINTENANCE_DATABASE_URL?.trim());
  console.log(JSON.stringify({ event: 'nonce_maintenance_config', modeEnabled: nonceModeEnabled, urlPresent: nonceUrlPresent }));
  if (nonceModeEnabled && nonceUrlPresent) {
    console.log(JSON.stringify({ event: 'nonce_maintenance_starting' }));
    let stopped = false;
    server.once('close', () => { stopped = true; });
    Promise.all([import('../commercial/nonce-maintenance.mjs'), import('pg')]).then(([{ runMaintenance }, { Client }]) => runMaintenance({
      connect: async () => {
        const client = new Client({ connectionString: process.env.NONCE_MAINTENANCE_DATABASE_URL, connectionTimeoutMillis: 10000 });
        try { await client.connect(); return client; } catch (error) { await client.end().catch(() => {}); throw error; }
      },
      sleep: ms => new Promise(resolve => { const timer = setTimeout(resolve, ms); timer.unref(); }),
      stopped: () => stopped,
      log: event => console.log(JSON.stringify(event))
    })).catch(() => console.warn(JSON.stringify({ event: 'nonce_maintenance_runner_failed' })));
  }
  if (process.env.STRIPE_LINK_RECOVERY_MODE === 'sandbox') {
    import('./stripe-link-recovery-startup.mjs').then(({startStripeLinkRecoveryRuntime})=>startStripeLinkRecoveryRuntime(server)).catch(()=>console.warn(JSON.stringify({event:'stripe_link_recovery_unavailable'})));
  }
  if (process.env.PAYNET_FIXTURE_MODE === 'offline_fixture' && process.env.PAYNET_FIXTURE_RECONCILE_MODE === 'offline_fixture') {
    import('./paynet-fixture-reconciliation-runtime.mjs').then(({startPaynetFixtureReconciliation})=>startPaynetFixtureReconciliation(server)).catch(()=>console.warn(JSON.stringify({event:'paynet_fixture_reconcile_unavailable'})));
  }
  if (process.env.PAYNET_FIXTURE_MODE === 'offline_fixture' && process.env.PAYNET_FIXTURE_REVIEW_MODE === 'offline_fixture') {
    import('./paynet-fixture-review-runtime.mjs').then(({startPaynetReviewRuntime})=>startPaynetReviewRuntime(server)).catch(()=>console.warn(JSON.stringify({event:'paynet_fixture_review_unavailable'})));
  }
  if (process.env.PAYNET_FIXTURE_MODE === 'offline_fixture' && process.env.PAYNET_FIXTURE_RECHECK_MODE === 'offline_fixture') {
    import('./paynet-fixture-recheck-runtime.mjs').then(({startPaynetRecheckRuntime})=>startPaynetRecheckRuntime(server)).catch(()=>console.warn(JSON.stringify({event:'paynet_fixture_recheck_unavailable'})));
  }
  if (process.env.PAYMENT_REPORT_MODE === 'sandbox') {
    import('./payment-report-runtime.mjs').then(({startPaymentReportRuntime})=>startPaymentReportRuntime(server)).catch(()=>console.warn(JSON.stringify({event:'payment_report_unavailable'})));
  }
  if (process.env.PAYNET_FIXTURE_MODE === 'offline_fixture') {
    import('./paynet-fixture-startup.mjs').then(({probePaynetFixtureRuntime})=>probePaynetFixtureRuntime()).catch(()=>console.warn(JSON.stringify({event:'paynet_fixture_unavailable'})));
  }
  if (process.env.STRIPE_CANCEL_MODE === 'sandbox') {
    import('./stripe-cancel-startup.mjs').then(({startStripeCancelRuntime})=>startStripeCancelRuntime(server)).catch(()=>console.warn(JSON.stringify({event:'stripe_cancel_unavailable'})));
  }
  if (process.env.DATABASE_URL) {
    probeCommercialDatabase().then(async status => { console.log(JSON.stringify({ event: 'commercial_database_probe', status })); if (status === 'ready') { console.log(JSON.stringify({ event: 'commercial_persistence_probe', status: await verifyCommercialPersistence() })); console.log(JSON.stringify({ event: 'commercial_subscription_schema', status: await installSubscriptionSchema() })); console.log(JSON.stringify({ event: 'commercial_receipt_inbox', status: await initializeReceiptInbox() })); } }).catch(() => console.warn('Commercial database probe failed'));
  }
}

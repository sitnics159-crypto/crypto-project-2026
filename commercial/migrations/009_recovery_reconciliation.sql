BEGIN;
CREATE VIEW commercial.test_recovery_issues AS
 SELECT 'activation_mismatch'::text AS issue,payment_id AS object_id FROM commercial.test_reconciliation WHERE status <> 'matched'
 UNION ALL
 SELECT 'unresolved_payment',p.id FROM commercial.test_payments p WHERE NOT EXISTS (SELECT 1 FROM commercial.test_activations a WHERE a.payment_id=p.id)
 UNION ALL
 SELECT 'paid_invoice_without_activation',i.id FROM commercial.invoices i WHERE i.status='paid' AND NOT EXISTS (SELECT 1 FROM commercial.test_activations a WHERE a.invoice_id=i.id)
 UNION ALL
 SELECT 'subscription_mismatch',a.subscription_id FROM commercial.test_activations a JOIN commercial.subscriptions s ON s.id=a.subscription_id JOIN commercial.invoices i ON i.id=a.invoice_id WHERE s.user_id IS DISTINCT FROM i.user_id OR s.plan_id IS DISTINCT FROM i.plan_id;
REVOKE ALL ON commercial.test_recovery_issues FROM PUBLIC;
GRANT SELECT ON commercial.test_recovery_issues TO commercial_test_auditor;
COMMIT;

-- OnePay: the server saves OnePay's transaction id (ipg_transaction_id) on the payment attempt when it opens the
-- payment page, so returns and callbacks can be checked against OnePay's status API.
-- It goes in payable_order_id (the column holds the gateway's id; named after the earlier gateway, PAYable).
grant update (payable_order_id) on public.payment_attempts to service_role;

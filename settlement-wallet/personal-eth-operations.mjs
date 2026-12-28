export function createPersonalEthOperations({withTransaction}) {
    if (typeof withTransaction !== 'function')
        throw new TypeError('transaction required');

    function owner(id) {
        if (typeof id !== 'string' ||
            !id.trim() || id.length > 256)
            throw new TypeError('invalid owner');
        return id;
    }

    return Object.freeze({
        async list(ownerId) {
            const id = owner(ownerId);

            const result = await withTransaction(db =>
                db.query(
                    `SELECT operation_id, chain_id,
                            sender_address, recipient_address,
                            amount_wei, estimated_fee_wei,
                            actual_fee_wei, tx_hash, status,
                            created_at, updated_at
                     FROM personal_wallet.eth_operations
                     WHERE owner_id = $1
                     ORDER BY created_at DESC, operation_id DESC
                     LIMIT 100`,
                    [id]
                )
            );

            return result.rows;
        }
    });
}

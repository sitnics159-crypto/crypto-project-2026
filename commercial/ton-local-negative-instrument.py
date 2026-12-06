import pathlib
p = pathlib.Path("lite-client/lite-client.cpp")
s = p.read_text()
needle = "  auto r_account_state_info = transaction_list.validate();"
assert s.count(needle) == 1
injection = r'''
  // Test-only instrumentation: keep the server response unchanged.
  auto local_negative = transaction_list;
  local_negative.hash = ton::Bits256::zero();
  CHECK(local_negative.hash != transaction_list.hash);
  auto rejected = local_negative.validate();
  CHECK(rejected.is_error());
  CHECK(rejected.error().message().str().find("transaction hash mismatch") != std::string::npos);
  LOG(INFO) << "LOCAL_TRANSACTION_HASH_REJECTION_CONFIRMED";
'''
# BufferSlice is move-only; clone the input explicitly.
injection = injection.replace("auto local_negative = transaction_list;", """block::TransactionList local_negative;
  local_negative.blkids = transaction_list.blkids;
  local_negative.lt = transaction_list.lt;
  local_negative.transactions_boc = transaction_list.transactions_boc.clone();""").replace("ton::Bits256::zero()", "ton::Bits256{}").replace("  CHECK(local_negative.hash !=", "  local_negative.hash.set_zero();\n  CHECK(local_negative.hash !=")
p.write_text(s.replace(needle, injection + needle))

# Exercise the original proof verifier on locally corrupted copies.
s = p.read_text()
start = s.index('void TestNode::got_account_state(')
end = s.index('void TestNode::run_smc_method(', start)
prefix, suffix = s[:start], s[end:]
s = s[start:end]
needle = "  auto r_info = account_state.validate(ref_blk, block::StdAddress(workchain, addr));"
assert s.count(needle) == 1
injection = r'''
  CHECK(account_state.shard_blk != account_state.blk);
  CHECK(account_state.shard_proof.size() > 0 && account_state.proof.size() > 0);
  auto original = account_state.validate(ref_blk, block::StdAddress(workchain, addr));
  CHECK(original.is_ok());
  for (int which = 0; which < 2; ++which) {
    block::AccountState damaged;
    damaged.blk = account_state.blk;
    damaged.shard_blk = account_state.shard_blk;
    damaged.shard_proof = account_state.shard_proof.clone();
    damaged.proof = account_state.proof.clone();
    damaged.state = account_state.state.clone();
    damaged.is_virtualized = account_state.is_virtualized;
    auto &bytes = which == 0 ? damaged.shard_proof : damaged.proof;
    auto corrupted = bytes.as_slice().str();
    corrupted[0] ^= 1;
    bytes = td::BufferSlice(corrupted);
    auto rejected = damaged.validate(ref_blk, block::StdAddress(workchain, addr));
    CHECK(rejected.is_error());
    auto message = rejected.error().message().str();
    CHECK(message.find(which == 0 ? "cannot deserialize shard configuration proof" :
                                    "cannot deserialize account proof") != std::string::npos);
    LOG(INFO) << (which == 0 ? "LOCAL_CORRUPTED_SHARD_BOC_REJECTED" :
                              "LOCAL_CORRUPTED_ACCOUNT_BOC_REJECTED");
  }
'''
p.write_text(prefix + s.replace(needle, injection + needle) + suffix)

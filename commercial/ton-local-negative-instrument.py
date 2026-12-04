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

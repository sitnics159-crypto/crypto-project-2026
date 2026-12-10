"""Read-only public Ethereum transaction lookup. Powered by Blockscout."""
import argparse
import json
import re
import sys
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener, HTTPRedirectHandler

HOSTS = {"mainnet": "https://eth.blockscout.com", "sepolia": "https://eth-sepolia.blockscout.com"}
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("Unexpected HTTP redirect")
def lookup(network, tx_hash):
    if network not in HOSTS or not re.fullmatch(r"0x[0-9a-fA-F]{64}", tx_hash):
        raise ValueError("Invalid network or transaction hash")
    base = HOSTS[network]
    request = Request(base + "/api/v2/transactions/" + tx_hash.lower(), headers={"Accept": "application/json", "User-Agent": "CryptoProject2026/1.0"})
    with build_opener(NoRedirect()).open(request, timeout=15) as response:
        raw = response.read(1048577)
    if len(raw) > 1048576:
        raise ValueError("Response too large")
    data = json.loads(raw)
    if not isinstance(data, dict) or str(data.get("hash", "")).lower() != tx_hash.lower():
        raise ValueError("Unexpected transaction response")
    def address(field):
        obj = data.get(field)
        return obj.get("hash") if isinstance(obj, dict) else None
    fee = data.get("fee")
    return {"network": network, "hash": data["hash"], "status": data.get("status"), "result": data.get("result"), "from": address("from"), "to": address("to"), "value_wei": data.get("value"), "fee_wei": fee.get("value") if isinstance(fee, dict) else None, "block_number": data.get("block_number"), "timestamp": data.get("timestamp"), "explorer": base + "/tx/" + tx_hash.lower(), "source": "Powered by Blockscout"}
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("network", choices=HOSTS)
    parser.add_argument("tx_hash")
    args = parser.parse_args()
    try:
        print(json.dumps(lookup(args.network, args.tx_hash), ensure_ascii=False))
    except HTTPError as exc:
        print(json.dumps({"error": "Explorer HTTP error", "http_status": exc.code}), file=sys.stderr)
        return 1
    except (URLError, ValueError, OSError) as exc:
        print(json.dumps({"error": "Lookup unavailable or invalid input"}), file=sys.stderr)
        return 1
    return 0
if __name__ == "__main__":
    sys.exit(main())

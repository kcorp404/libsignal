# Received

[Open Received](https://received-66296793630.northamerica-northeast1.run.app) · [Upstream libsignal](https://github.com/signalapp/libsignal) · [License](../LICENSE)

Received is an experimental browser messenger with an independent backend. It runs the fork's Rust libsignal protocol in WebAssembly. It has its own users and cannot exchange messages with Signal. It is unaffiliated with Signal and Mullvad.

**Trial service.** Hosting may stop and messages may be lost when trial credits expire or run out. Do not depend on this deployment for sensitive conversations or long-term storage.

## Start a conversation

1. Choose a username beginning with a letter. Names are case-insensitive and may contain 3–24 letters, digits or underscores.
2. Save all 16 words in order in a password manager or on paper. Anyone with your words and username can sign in. No reset or alternate recovery is available.
3. Select **New chat** and enter another Received username. Use the shield to compare fingerprints through a separate trusted channel before sharing anything private.

Signing in on another device replaces the previous session. Refreshing the page clears access. The server expires sessions after 12 hours. Only visible tabs poll for messages.

## Run locally

From this directory on Node.js 24, run the following commands. The compiled web client and WebAssembly are included.

```sh
npm ci
npm test
npm start
```

Visit http://127.0.0.1:8787 in a modern browser. Local data goes to received.sqlite. The tests use separate in-memory databases unless RECEIVED_TEST_URL is set for the API test. The UI test uses the built client with a simulated DOM.

## Rebuild

For frontend edits run `npm run build`. To rebuild the bridge from this checkout, install Rust with the wasm32-unknown-unknown target, protoc and wasm-bindgen-cli 0.2.130. From this directory run

```sh
cd bridge
cargo build --locked --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir ../public/pkg target/wasm32-unknown-unknown/release/received.wasm
cd ..
npm run build
npm test
```

## Deployment

The Dockerfile runs the Node server on Cloud Run with a dedicated runtime service account granted roles/datastore.user. K_SERVICE selects the native Firestore default database. An explicit RECEIVED_FIRESTORE environment flag selects the same backend for development with application default credentials. In local mode the server binds only to loopback. Keep the public service behind HTTPS. The included .gcloudignore limits uploads to the runtime and public assets. Keep browser source, bridge source and this fork available to users under the AGPL.

## Design and limitations

- The browser samples 16 independent words uniformly from the 2,048-word English BIP39 list using the browser CSPRNG. This gives 176 random bits. The phrase is not a wallet mnemonic. HKDF-SHA-256 with the username and distinct labels derives an Ed25519 authentication seed and an AES-256-GCM vault key.
- Login signs a rotating challenge, username and hash of a fresh session token. The server stores a public verification key and token hash. The client does not persist the words or send them to the server. Copying the phrase exposes it to the system clipboard. JavaScript cannot guarantee memory erasure.
- The Rust bridge initializes libsignal sessions with signed EC and reusable Kyber prekeys. This prototype lacks a one-time prekey pool, automatic prekey rotation, persistent Kyber replay tracking and linked-device management. First contact trusts the directory. Check the account fingerprints independently. A changed key is rejected until the chat is removed.
- The browser encrypts the account keys, protocol state and recent history together with a random nonce and authenticated username and version. Delivery and state updates use transactions. The backup allows restoration and weakens protection against later theft of the account key. The server could roll back an entire account snapshot or serve a malicious client. This software has not had an independent security audit.
- The service sees usernames, public bundles, traffic metadata and the delivery queue. It can infer contact relationships. No sealed sender, contact discovery, group chats, media, or calls are implemented. Rate limits are instance-local. The application is intended for small-scale testing.
- Each account holds up to 24 chats and 100 messages per chat. Older history is trimmed to fit a 600,000-character encrypted vault. The queue holds up to 64 envelopes or roughly 290 KB. At the chat limit, messages from new users are discarded with a warning. Removing a chat clears that user's copy and trust state. It does not erase the other person's copy.
- The app uses an original red mark. See the [bundled licenses](public/credits.txt) and [libsignal license](../LICENSE).


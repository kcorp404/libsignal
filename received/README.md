# Received

[Open Received](https://received-66296793630.northamerica-northeast1.run.app) · [Upstream libsignal](https://github.com/signalapp/libsignal) · [License](../LICENSE)

Received is an experimental browser messenger with an independent backend. It runs the fork's Rust libsignal protocol in WebAssembly. It has its own users and cannot exchange messages with Signal. It is unaffiliated with Signal and Mullvad.

**Trial service.** Hosting may stop and messages may be lost when trial credits expire or run out. Do not depend on this deployment for sensitive conversations or long-term storage.

## Start a conversation

1. Choose a username beginning with a letter. Names are case-insensitive and may contain 3–24 letters, digits or underscores.
2. Save all 16 words in order in a password manager or on paper. Anyone with your words and username can sign in. No reset or alternate recovery is available.
3. Select **New chat** and enter another Received username. Open Chat settings → Compare fingerprints to compare fingerprints through a separate trusted channel before sharing anything private.

Signing in on another device replaces the previous session. Refreshing the page clears access. The server expires sessions after 12 hours. Keep the app open for incoming calls. Browsers may suspend background tabs.

## Forums In Received

Open [Forums](https://received-66296793630.northamerica-northeast1.run.app/#forums) with your Received username. Home shows your subscriptions once you join a community. All shows every accessible community. Choose the blue sidebar buttons to post text, share a link or create a community. On a small screen, expand the sidebar first. The starter discussions are labeled Received HQ.

The interface and rankings take inspiration from [Reddit's archived source](https://github.com/reddit-archive/reddit/tree/753b17407e9a9dca09558526805922de24133d53), including the [ranking functions](https://github.com/reddit-archive/reddit/blob/753b17407e9a9dca09558526805922de24133d53/r2/r2/lib/db/_sorts.pyx). Received implements its own React views, artwork, Node service and data model. It has no connection to Reddit accounts or payments.

- **Visibility**. Threads and replies carry your username and are readable by signed-in Received users. The Lounge requires active Gold. The server stores forum content, subscriptions, votes, reports, receipts and inbox activity in readable form. Gold gifts can hide your name from the recipient. The service can still associate them with your account.
- **Citations**. Choose the quotation mark in a chat, search for a thread, review its card and select Send citation. Alternatively choose send to chat on a post. Public thread cards carry a versioned snapshot of the title, excerpt, author, community, score and comment count in the encrypted message. Opening one requests the current thread using the reader's session. Pasting a link sends plain text. The Lounge is excluded from the picker. Editing or deleting a post cannot revoke previously sent snapshots. A modified sender can forge a snapshot, so check the live thread when attribution matters.
- **Gold**. The simulated checkout loads pretend creddits on the signed-in account. One buys 30 days of Gold for yourself or the author of a post or reply. There is no payment processor, card form, recurring charge or cash value. Transaction IDs prevent a retry from spending or granting the same credits twice.
- **Moderation**. Community owners can edit the sidebar, review reports, pin or lock threads and remove posts or replies. Reports on the starter communities have no staffed review queue. Refresh a thread to see new replies.
- **Scope**. This small trial uses separate transactional records for the directory, individual discussions, profiles and orders. Each has a 900,000-byte limit. Comments nest up to 15 levels. There is no complete legacy Reddit feature set, advertising, wiki, custom CSS, automated moderation or Reddit data import.

## Desktop renderer and calling

The [renderer port](desktop/README.md) uses React components, Sass and symbols from Signal Desktop. The registration page accepts a username and a random key. An [independent local experiment](local/README.md) can request a linked device on the actual Signal network through signal-cli. Do not expose the local bridge to the internet.

- Choose New chat for an exact username, Note to Self or a fixed group with up to seven other people. Group delivery encrypts each envelope separately through libsignal and commits the deliveries together. Group membership is visible to participants and inferable from traffic. It does not implement Signal private groups.
- Use the phone or camera icon for calls of up to four participants. The browser handles media through WebRTC. Secret SDP and ICE data travel as encrypted chat envelopes. Each pair negotiates separately. Use Settings → Always relay calls to hide your IP from peers. Voice, camera, screen sharing, mute, minimize, decline and hang up require a compatible browser. A screen share replaces your outgoing video track. A browser may block ringing or autoplay.
- Use the plus button for attachments up to 8 MiB, the microphone for voice messages up to two minutes and the chart icon for a poll. Files get individual AES-GCM keys sent inside the message. The hosted bucket is private and schedules deletion after seven days. A downloaded copy is outside that retention policy. Local test files live in memory.
- Use the message menu for replies, reactions, edits, forwarding and deletion. Deletion for everyone is a request to participating clients and cannot revoke saved copies. Text stories expire from the interface after 24 hours. Timed messages and story expiration depend on clients processing updates.
- Missing features include linked-device synchronization for Received, full group administration, call links, a scalable conference server, background calls with the tab closed, story media, sticker packs, history import and full native OS integration. It is a partial port and does not provide Signal feature parity.

## Run locally

From this directory on Node.js 24, run the following commands. The compiled web client and WebAssembly are included.

```sh
npm ci
npm test
npm start
```

Visit http://127.0.0.1:8787 in a modern browser. Local data goes to received.sqlite. The tests use in-memory databases by default. The browser suite runs separate Chrome contexts with synthetic audio and video and requires Chrome installed. Set RECEIVED_TEST_URL only to test a deployment you operate. This creates temporary test accounts and a small encrypted file on that deployment. Set TURN_HOST and TURN_KEY together to test relay-only calls against your own TURN server.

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

Set MEDIA_BUCKET to a private bucket with object access for the runtime identity and a seven-day deletion rule. TURN_HOST names an authenticated coturn relay. Mount TURN_KEY from Secret Manager. The relay provisioning script expects a dedicated Debian VM with an external address, a service identity with secret access to turn-key, TCP/UDP port 3478 and UDP ports 49160–49260. The runtime issues time-limited credentials to signed-in users. Unconfigured local builds use STUN only. A relay consumes compute and network credits separately from the application.

## Design and limitations

- The browser samples 16 independent words uniformly from the 2,048-word English BIP39 list using the browser CSPRNG. This gives 176 random bits. The phrase is not a wallet mnemonic. HKDF-SHA-256 with the username and distinct labels derives an Ed25519 authentication seed and an AES-256-GCM vault key.
- Login signs a rotating challenge, username and hash of a fresh session token. The server stores a public verification key and token hash. The client does not persist the words or send them to the server. Copying the phrase exposes it to the system clipboard. JavaScript cannot guarantee memory erasure.
- The Rust bridge initializes libsignal sessions with signed EC and reusable Kyber prekeys. This prototype lacks a one-time prekey pool, automatic prekey rotation, persistent Kyber replay tracking and linked-device management. First contact trusts the directory. Check the account fingerprints independently. A changed key is rejected until the chat is removed.
- The browser encrypts the account keys, protocol state and recent history together with a random nonce and authenticated username and version. Delivery and state updates use transactions. The backup allows restoration and weakens protection against later theft of the account key. The server could roll back an entire account snapshot or serve a malicious client. This software has not had an independent security audit.
- The service sees usernames, public bundles, traffic metadata and the delivery queue. It can infer contact relationships. No sealed sender or address book discovery is implemented. Rate limits are instance-local. The application is intended for small-scale testing.
- History holds at most 100 messages per chat. Additional incoming identities are dropped once the vault has 32 chat entries. Older history is trimmed to fit a 600,000-character encrypted vault. The queue holds up to 64 envelopes or roughly 290 KB. Removing a chat clears that user's copy and trust state. It does not erase the other person's copy.
- The app uses an original red mark. See the [bundled licenses](public/credits.txt) and [libsignal license](../LICENSE).

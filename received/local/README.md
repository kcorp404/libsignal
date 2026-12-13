# Received Local

This separate experimental client runs on Windows. It uses the ported Signal Desktop renderer components for registration, sidebar, conversations and timestamps. A [signal-cli](https://github.com/AsamK/signal-cli) subprocess connects to the real Signal service. The public Received backend is never involved. Neither project is an official Signal product.

## Start

Install Node 24 and Chrome for the browser tests. Set SIGNAL_HOME to a private directory containing the extracted signal-cli-0.14.11 distribution and the extracted Windows x64 Temurin 25 JRE in a jdk…jre directory. Use release archives from [signal-cli](https://github.com/AsamK/signal-cli/releases/tag/v0.14.11) and [Adoptium](https://github.com/adoptium/temurin25-binaries/releases). The default layout puts these under work/link outside the checkout.

Run npm ci, npm run build and npm run local from the received directory. Open http://127.0.0.1:8791 on this PC, generate a QR code and approve Received Local under Linked devices on the phone. Never send a screenshot of the QR. Unlink from the phone when finished.

## Limits

- Only use a trusted single-user PC. The server binds to IPv4 loopback. It checks browser origin, host and request headers but has no independent local password. Other apps or users on this PC may be able to access it. Do not publish, proxy, tunnel or forward the local port.
- The CLI keeps device keys and Signal state under SIGNAL_HOME/profile. Keep this directory private and out of git. The local service buffers up to 300 messages in memory. Closing a browser tab does not stop the local process or unlink the device.
- Experimental direct and group text messaging only. Incoming texts begin when the bridge receives them. No historical sync, media, calls or full disappearing-message guarantees. Use a test account. This bridge may stop working when Signal changes its service.
- To disconnect, remove Received Local under Linked devices in Signal. Stopping the server alone leaves the linked credentials on disk.

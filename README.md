# Home Meds — medicine inventory

A small self-hosted app for the home medicine cabinet. Scan the barcode on a pack with your phone,
keep track of what is in stock, and get expired packs flagged so they get thrown out.

- Open **https://meds.local** on any phone or laptop on the home network (mDNS, no port to type).
- Add a pack by photographing the box: barcodes are decoded from the photos (the small square GS1
  DataMatrix carries the GTIN, **expiry**, lot and serial) and a local vision model reads the rest.
- Several barcodes can point at one medicine (manufacturer code + pharmacy sticker).
- Cards show what is in stock; tap one for the packs. **−** takes out a pack in one tap when all
  packs share the same expiry, and asks which pack when they differ (Undo offered); **+** asks "same expiry as the last pack?" and adds it in one tap, or opens
  the date picker if the new pack differs. Each pack also has its own **Take out** with a reason.
  Two tabs: Stock and Expiry; adding is done from Stock.
- **Expired packs are never removed automatically.** They stay in red with a **Throw out** button so
  the bin and the app agree. Undo is offered after every removal.
- Search by name, brand, category or purpose tag ("headache", "fever", "kids"…).
- Unknown barcodes are looked up online (Open Food/Products/Beauty Facts, upcitemdb); medicines are
  rarely there, so you usually type the name once. After that every scan is recognised.
- Installable as a home-screen app (PWA); works offline for browsing once loaded.

Runs in Docker as three containers: `medicine-proxy` (nginx, HTTPS on 443), `medicine-app`
(Node + SQLite at `data/medicine.db`), `medicine-ollama` (local vision model for box photos) and
`medicine-mdns` (Avahi announcing `meds.local`).
It is completely separate from the gym app on port 80, so it can be exposed on its own later.

## Screenshots

Taken from a demo instance with made-up stock.

<table><tr>
<td align="center" valign="top"><img src="docs/screenshots/stock.png" width="200" alt="1. Stock, with expired and expiring packs flagged"><br><sub>1. Stock, with expired and expiring packs flagged</sub></td>
<td align="center" valign="top"><img src="docs/screenshots/add.png" width="200" alt="2. Add by camera or by hand"><br><sub>2. Add by camera or by hand</sub></td>
<td align="center" valign="top"><img src="docs/screenshots/form.png" width="200" alt="3. The manual form"><br><sub>3. The manual form</sub></td>
<td align="center" valign="top"><img src="docs/screenshots/pack.png" width="200" alt="4. A medicine's packs: take out, add, link barcodes"><br><sub>4. A medicine's packs: take out, add, link barcodes</sub></td>
<td align="center" valign="top"><img src="docs/screenshots/expiry.png" width="200" alt="5. Expiry check"><br><sub>5. Expiry check</sub></td>
</tr></table>

## Install and run

Needs Docker with the Compose plugin on a machine in your home network. The stack as shipped also expects an NVIDIA GPU with the NVIDIA Container Toolkit, used by the local vision model that reads box photos.

```sh
git clone https://github.com/Suhail-S/medicine_inventory.git && cd medicine_inventory
cp .env.example .env          # adjust MEDS_HOST / LAN_IP if needed
cp dns/dnsmasq.conf.example dns/dnsmasq.conf   # phone book for the Tailscale setup below (the dns container mounts it)
sh tls/make-certs.sh          # private root CA + server certificate (uses docker, no host tools)
docker compose up -d --build
```

Firewall (once, needs sudo):

```sh
# replace 192.168.0.0/24 with your own LAN subnet
sudo ufw allow from 192.168.0.0/24 to any port 443 proto tcp comment 'meds.local https'
sudo ufw allow from 192.168.0.0/24 to any port 5353 proto udp comment 'mDNS'
```

## Trust the certificate on each phone (once)

The camera only works over HTTPS, and browsers only accept HTTPS from a certificate they trust.
`make-certs.sh` created a private root CA for your home; install it once per device:

**iPhone / iPad**
1. Safari → `https://meds.local/ca.crt` (accept the warning once) → *Allow* the profile download.
2. Settings → *Profile Downloaded* → Install.
3. Settings → General → About → **Certificate Trust Settings** → enable full trust for *Home Meds Local CA*.
4. Open `https://meds.local` again: no warning. Share → **Add to Home Screen**.

**Android**
1. Chrome → `https://meds.local/ca.crt` (download).
2. Settings → Security → Encryption & credentials → Install a certificate → **CA certificate** → pick the file.
3. Open `https://meds.local` in Chrome → ⋮ → *Install app* / *Add to Home screen*.

**Mac / Windows / Linux**: import `tls/ca/ca.crt` into the system trust store (Keychain "System" →
always trust; Windows "Trusted Root Certification Authorities"; Linux `/usr/local/share/ca-certificates`).

Compare the fingerprint printed by `make-certs.sh` with the one shown on the device if you want to
be sure. Phones that cannot resolve `.local` (older Android) can use `https://<LAN_IP>`.

## Photo tips

- **Front of the box**: fill the frame, good light, no glare. This is where the name and strength are read.
- **Expiry close-up**: get close to the printed EXP / LOT. The model reads it, and if the pack has
  the small square code (GS1 DataMatrix) the decoder gets the exact date from it.
- **Barcodes**: one close-up per barcode, sharp and filling the frame. A whole-box photo is usually
  too small to decode. Two barcodes (box + pharmacy sticker) are both linked to the medicine, so next
  time either one is enough.
- Skip any step that does not apply; one photo is enough for a known product with a readable barcode.
- **One pack per scan, nothing else in the frame.** A second box in a photo means a second barcode,
  and the app would have to guess which one is yours. It now keeps only codes that agree with the
  printed lot / GTIN it reads and reports the ones it ignored, but keeping other boxes out of shot is
  the reliable way.

## Adding a pack (camera or manual)

Tap **＋ Add** on the Stock screen and choose:

- **Scan the box with the camera** — a step-by-step guide opens the phone camera for the front of
  the box, the back, a close-up of the expiry date, the barcode on the box and, if there is one, the
  pharmacy or country sticker (many packs carry two barcodes; both get linked to the medicine). Then
  the app decodes the barcodes (on the phone and again on the server), matches a known product, and
  a small vision model (Qwen3-VL 4B instruct in the `medicine-ollama` container) reads the printed
  EXP / LOT / GTIN and, for a new product, its name, brand, strength, form, category, purpose tags and
  a note. A known product is added as a new pack straight away (its own expiry and lot, the old packs stay), with Undo; if no date could be read you are asked for it. You check the pre-filled form
  and confirm; nothing is sent outside the house. Pharmacy stickers are used only as a hint for the
  name: they start with the pharmacy's name and abbreviate the product.
- **Type it in manually** — the plain form, with a "Fill in from photos of the box" button that
  runs the same camera guide.

On a medicine's page the 📷 button next to the barcodes photographs another barcode and links it.

The model needs a graphics card, and the cards are normally busy mining. The app **borrows the
6 GB RTX 3050** (`GPU#02`) from RainbowMiner just for this:

1. It adds `GPU#02` to `ExcludeDeviceName` in RainbowMiner's `Config/config.txt` (a one-time backup of the original is
   kept at `data/miner-config.backup.txt`). RainbowMiner notices on its next cycle (up to 60 s) and
   restarts its miners without that card.
2. The app watches the card with `nvidia-smi` and, once it is idle, runs the model (a few seconds).
   The model is unloaded immediately after each photo.
3. Seven minutes after the last photo (`GPU_HOLD_SECONDS`) it removes the exclusion again and the
   miner takes the card back on its next cycle, so several medicines in a row never wait twice.

If the miner has not left the card after `GPU_WAIT_SECONDS` (100 s; RainbowMiner normally reacts
within one 60 s cycle), the photos are processed anyway on the shared card, which takes a few
minutes instead of seconds. The one known case: RainbowMiner's **daily donation window**
(`Donate: 24` in its config = 24 minutes a day mining to the developer), during which it ignores
config changes. Setting `Donate` to its minimum shortens that window.

Measured on this server: a three-photo identification takes about 40-80 s the first time (mostly
waiting for RainbowMiner's next cycle) and 15-25 s while the card is still held. Take the **front**
of the box in good light; without it the model guesses the form and purpose. For the close-up, fill
the frame with the barcode and the printed EXP / LOT so both the decoder and the model can read them.

Requirements (one-off):
- NVIDIA container toolkit so Docker can use the GPU: see README of the toolkit, then
  `sudo nvidia-ctk runtime configure --runtime=docker && sudo systemctl restart docker`.
- `VISION_GPU_UUID` in `.env` must be the UUID of the card to borrow (`nvidia-smi -L`) and
  `VISION_GPU_NAME` RainbowMiner's name for it (`GPU#02` = third NVIDIA card).
- The first photo downloads the model (~3 GB) into `./ollama/`; later photos are quick.

Turn it off by removing `OLLAMA_URL` from the `medicine` service (the button disappears), or keep
the model but stop borrowing by unsetting `MINER_CONFIG` (then the model shares the card with the
miner). `curl -k https://meds.local/api/identify/status` shows the current state.

## Name, port, second machine

- `MEDS_HOST` in `.env` is the name; only `.local` names are announced by mDNS. Any other name
  (e.g. `meds.home`) needs a DNS record on the router. Re-run `make-certs.sh` after changing names.
- Two Avahi daemons (gym + meds) share UDP 5353 on this server. Avahi logs a warning about "another
  mDNS stack"; that is expected. If `meds.local` ever resolves unreliably, the fallback is to stop
  `medicine-mdns` and let the gym's Avahi announce both names: in `workout_tracker/docker-compose.yml`
  set the mdns service's `MDNS_HOSTS=gym.local meds.local`.
- `http://meds.local` (port 80) reaches the gym proxy and shows "Nothing here" — always use **https://**.

## Renewing the certificate

The server certificate lasts ~2 years (Apple's limit). `sh tls/make-certs.sh` renews it automatically
when it is within 30 days of expiry; `--renew` forces it. The root CA lasts 10 years, so phones do not
need anything reinstalled. Then `docker compose restart proxy`.

## Backups and updates

```sh
cp data/medicine.db data/backups/medicine-$(date +%F).db      # backup (SQLite, single file)
docker compose up -d --build                                   # after pulling changes
docker compose logs -f medicine                                # app logs
```

## Development

No Node on the server is needed; use containers:

```sh
docker run --rm -v "$PWD/server:/s" -w /s node:24-alpine sh -c "npm install && npm test"   # API tests
docker run --rm -v "$PWD/client:/c" -w /c node:24-alpine sh -c "npm install && npm run build"
```

With Node installed locally: `cd server && npm start` (port 8080) and `cd client && npm run dev`
(Vite on 5173, served over HTTPS when `tls/server.crt` exists so a phone can test the camera).

## Away from home (Tailscale)

The family reaches `https://meds.home` from anywhere through Tailscale, a private network between
their phones and this stack. Nothing is opened on the router, only enrolled phones get in, and only
this stack is reachable (the node `meds` shares its network with `medicine-proxy` and `medicine-dns`
alone). Phones keep using the same name and icon at home and
away; at home Tailscale sends the traffic over the Wi-Fi directly.

How it fits together:

- `medicine-tailscale` — the node. Login state is in `data/tailscale/`, so rebuilds stay logged in.
- `medicine-dns` — dnsmasq with one line per app (`dns/dnsmasq.conf`): `meds.home` → the node's
  Tailscale address. Reachable only through Tailscale; on the Wi-Fi the router's DNS Host table
  answers instead. **Every `.home` name must be listed** (gym.home, lab.home point at the server's
  LAN address until they get their own node), because split DNS sends all `.home` questions here.
- Tailscale's DNS setting "for `home`, ask that address" (split DNS) makes every enrolled phone use
  it for `.home` names and nothing else. Only `.home` lookups and traffic to the server go through
  Tailscale; the rest of the phone's traffic is untouched.

### Set up once (admin)

1. Sign in at login.tailscale.com with the family account (one account for all phones is fine:
   the free plan allows unlimited devices).
2. First login of the node:
   ```sh
   docker compose exec tailscale tailscale up --hostname=meds --accept-dns=false
   ```
   Open the printed link on a phone that is signed in and tap **Connect**. Do not run `tailscale up`
   again while waiting — each run makes a new link and cancels the old one.
3. Put the node's address into the phone book and restart it:
   ```sh
   docker compose exec tailscale tailscale ip -4          # e.g. 100.x.y.z
   sed -i 's|^address=/meds.home/.*|address=/meds.home/100.x.y.z|' dns/dnsmasq.conf
   docker compose restart dns
   ```
4. Admin console → **DNS** → Nameservers → **Add nameserver** → Custom → that address →
   **Restrict to domain** → `home` → Save.
5. Recommended: Settings → **Device approval** on, so a phone signing in with the family account
   still needs your OK.

Restarting the node: the proxy and dns live inside its network, so restart all three together
(`docker compose restart tailscale proxy dns`), never the node alone.

### Each phone (once)

1. Install Tailscale (App Store / Play Store; Huawei: the APK from tailscale.com works without
   Google services) and sign in with the family account. Leave it on — it only carries traffic for
   the server and costs about 1 % battery a day.
2. Trust the home CA if not done yet (section above).
3. Open `https://meds.home` with Wi-Fi off to check, then add it to the home screen as usual.
   Huawei: exclude Tailscale from battery optimisation or it may be killed in the background.

### Adding the gym later

Same recipe in the gym stack: its own `tailscale` node next to its proxy, one more line in
`dns/dnsmasq.conf` (`address=/gym.home/<its address>`), `docker compose restart dns`.

## API cheat sheet

```
POST /api/scan {raw}                       decode a code → product + GS1 expiry/lot, or lookup
GET  /api/products?q=&category=&status=    cards (status: expired|soon|instock)
POST /api/products                         {name, form, category, tags[], barcode{display}, unit{expiry…}}
GET  /api/products/:id                     packs, barcodes, history
POST /api/products/:id/units               add packs      POST /api/products/:id/barcodes  link a code
POST /api/units/:id/remove {reason}        take out / throw out;  POST /api/units/:id/restore  undo
GET  /api/expiring                         expired + expiring soon
```

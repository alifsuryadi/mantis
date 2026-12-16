# Deploy Mantis di VM sendiri

Panduan ini untuk memasang Mantis di satu VM Linux dan membukanya lewat HTTPS. Instalasi lengkap,
pilihan lain dan pemecahan masalah ada di [INSTALL.md](../INSTALL.md).

## Sebelum mulai

- **Izin.** Mantis adalah produk internal PT Visionet Data Internasional. Pastikan pemasangan di
  luar lingkungan Visionet sudah disetujui.
- **Target.** Mantis menjalankan alat uji penetrasi sungguhan. Arahkan hanya ke sistem milik
  sendiri atau yang izin tertulisnya sudah ada, misalnya lab OWASP Juice Shop atau DVWA.
- **Lisensi.** Mantis berlisensi AGPL-3.0. Kalau konsol dipakai orang lain lewat jaringan, kode
  sumbernya harus tetap tersedia bagi mereka. Repo publik sudah memenuhi syarat itu.

## Kebutuhan VM

| Item | Minimum |
| --- | --- |
| OS | Ubuntu 22.04 atau 24.04 (distro lain dengan Docker juga bisa) |
| CPU dan RAM | 2 vCPU, 8 GB RAM |
| Disk | 40 GB kosong |
| Software | Docker Engine 24+ dengan plugin Compose v2 |
| Jaringan | Port 22, 80, 443 terbuka dari luar; port 8787 dan 8788 kosong di host |
| Lainnya | Domain yang diarahkan ke IP VM, atau alamat `IP-dengan-strip.sslip.io` |

Tidak perlu build: VM menarik image jadi dari GitHub Container Registry. Unduhan pertama sekitar
beberapa GB, jadi tunggu beberapa menit sesuai kecepatan jaringan VM.

## 1. Pasang Mantis dari image rilis

Kalau Docker belum ada, pasang dulu dengan script resmi Docker:

```bash
curl -fsSL https://get.docker.com | sudo sh
```

Lalu ambil file compose rilis `v1.0.0` dan buat `.env`:

```bash
mkdir -p ~/mantis && cd ~/mantis
curl -fsSLO https://raw.githubusercontent.com/alifsuryadi/mantis/v1.0.0/docker-compose.ghcr.yml
curl -fsSLO https://raw.githubusercontent.com/alifsuryadi/mantis/v1.0.0/.env.example
cp .env.example .env
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env
sed -i "s/^ARTEX_RUNNER_TOKEN=.*/ARTEX_RUNNER_TOKEN=$(openssl rand -hex 32)/" .env
mkdir -p data keys
```

Tarik semua image, termasuk image sandbox per tugas, lalu nyalakan:

```bash
sudo docker compose -f docker-compose.ghcr.yml --profile build-only pull
sudo docker compose -f docker-compose.ghcr.yml up -d
```

`--profile build-only` wajib ikut di perintah `pull`: tanpa itu `mantis-worker` dan
`mantis-egress-proxy` tidak terunduh, stack tampak sehat, tetapi tugas pertama gagal.

Periksa hasilnya:

```bash
sudo docker compose -f docker-compose.ghcr.yml ps
curl -sS http://127.0.0.1:8787/api/health
```

`artex`, `artex-runner` dan `postgres` harus berstatus Up, dua yang terakhir healthy, dan
`/api/health` menjawab `{"ok":true}`. Nama service `artex` memang dipertahankan demi kompatibilitas;
image yang berjalan adalah `ghcr.io/alifsuryadi/mantis`.

## 2. Buka lewat HTTPS dengan Caddy

Konsol sengaja hanya mendengarkan di `127.0.0.1:8787`. Jangan ubah `ARTEX_BIND_ADDR` ke `0.0.0.0`:
port yang dipublikasikan Docker melewati aturan ufw, sehingga konsol akan terbuka ke internet tanpa
HTTPS. Buka konsol lewat reverse proxy saja.

```bash
sudo apt install -y caddy
```

Ganti isi `/etc/caddy/Caddyfile` dengan blok berikut. Ganti `mantis.contoh.id` dengan domain atau
alamat sslip.io VM, misalnya `203-0-113-10.sslip.io`.

```caddyfile
mantis.contoh.id {
	encode gzip
	reverse_proxy 127.0.0.1:8787 {
		# Aliran aktivitas (SSE): kirim event begitu ada
		flush_interval -1
	}
}
```

```bash
sudo systemctl reload caddy
```

Caddy mengambil sertifikat Let's Encrypt sendiri; port 80 dan 443 harus bisa dijangkau dari internet.

Supaya Mantis membaca IP asli pengunjung (dipakai pembatas percobaan login), percayai gateway
jaringan Docker tempat Caddy masuk:

```bash
GW=$(sudo docker network inspect mantis_default -f '{{(index .IPAM.Config 0).Gateway}}')
sed -i "s#^ARTEX_TRUSTED_PROXIES=.*#ARTEX_TRUSTED_PROXIES=$GW/32#" .env
sudo docker compose -f docker-compose.ghcr.yml up -d
```

## 3. Firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

## 4. Login pertama

1. Buka `https://<domain>/`. Kunjungan pertama diarahkan ke `/setup`.
2. Ambil setup token dari log, langsung di VM:

   ```bash
   cd ~/mantis && sudo docker compose -f docker-compose.ghcr.yml logs artex | grep -i "setup token"
   ```

3. Tempel token, lalu buat password admin. Token hanya berlaku sekali. Sesudahnya login dengan
   username `admin` dan password itu.

Setup token tidak perlu dikirim ke siapa pun. Siapa pun yang memegangnya sebelum setup selesai bisa
mengklaim konsol, jadi selesaikan langkah ini segera setelah instalasi.

## 5. API key LLM

Masukkan key di **System → LLM** dari dalam konsol. Pakai key milik sendiri dan jangan
membagikannya lewat chat atau email. Konsol tetap bisa dibuka tanpa key, tetapi tugas eksplorasi
belum bisa berjalan.

## 6. Update ke rilis berikutnya

Ganti `1.0.0` dengan nomor rilis baru dari halaman
[Releases](https://github.com/alifsuryadi/mantis/releases):

```bash
cd ~/mantis
sed -i "s/^#\? *ARTEX_IMAGE_TAG=.*/ARTEX_IMAGE_TAG=1.0.1/" .env
grep -q '^ARTEX_IMAGE_TAG=' .env || echo "ARTEX_IMAGE_TAG=1.0.1" >> .env
sudo docker compose -f docker-compose.ghcr.yml --profile build-only pull
sudo docker compose -f docker-compose.ghcr.yml up -d
```

Kalau rilis baru juga mengubah `docker-compose.ghcr.yml`, unduh ulang file itu dari tag rilisnya
sebelum `pull`. Migrasi database berjalan otomatis saat container `artex` start.

## 7. Backup

Simpan dump PostgreSQL bersama folder `./data` dan `./keys`. Tanpa `keys/secret.key`, rahasia
terenkripsi di database (termasuk API key) tidak bisa dipulihkan. Detailnya di
[README, Backups](../README.md#backups).

## Yang jangan dibagikan

- File `.env` dan folder `keys/`.
- Setup token, password admin dan API key LLM.
- Akses SSH ke VM.

## Masalah yang sering muncul

| Gejala | Penyebab dan solusi |
| --- | --- |
| `https://<domain>` tidak menjawab | Cek `sudo systemctl status caddy`, DNS domain, dan port 80/443 di ufw serta firewall penyedia cloud |
| Tugas pertama gagal dengan `No such image` untuk `mantis-worker` atau `mantis-egress-proxy` | Image sandbox belum ditarik: `sudo docker compose -f docker-compose.ghcr.yml --profile build-only pull` |
| Container `artex` restart terus | `sudo docker compose -f docker-compose.ghcr.yml logs artex --tail 100`, lalu lihat [INSTALL.md, Troubleshooting](../INSTALL.md#troubleshooting) |
| `pull` gagal dengan `denied` | Package GHCR belum publik, atau tag salah ketik. Cek tag di halaman Releases |
| Setup token hilang | Baca lagi dari log (langkah 4). Kalau setup sudah selesai, pakai password admin |

## Daftar uji setelah instal

1. `sudo docker compose -f docker-compose.ghcr.yml ps`: `artex`, `artex-runner` dan `postgres` berstatus Up.
2. `https://<domain>/` membuka `/setup`, token dari log diterima, lalu login dengan username `admin` berhasil.
3. Setelah login, Dasbor menampilkan sapaan "Good …, <username>" dengan label Live oranye.
4. Dari komputer lain, port 8787 tidak bisa dibuka (`curl -m 5 http://<IP>:8787` gagal) dan hanya
   443 yang melayani konsol.
5. Setelah API key dimasukkan, buat satu tugas ke target lab yang diizinkan dan pastikan aktivitas
   muncul di Activity feed.

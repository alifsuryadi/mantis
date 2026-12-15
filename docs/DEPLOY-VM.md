# Deploy Telisik (konsol Mantis) di VM sendiri

Panduan ini untuk memasang Telisik di satu VM Linux dan membukanya lewat HTTPS. Instalasi lengkap,
pilihan lain dan pemecahan masalah ada di [INSTALL.md](../INSTALL.md).

## Sebelum mulai

- **Izin.** Telisik adalah produk internal PT Visionet Data Internasional. Pastikan pemasangan di
  luar lingkungan Visionet sudah disetujui.
- **Target.** Mantis menjalankan alat uji penetrasi sungguhan. Arahkan hanya ke sistem milik
  sendiri atau yang izin tertulisnya sudah ada, misalnya lab OWASP Juice Shop atau DVWA.
- **Lisensi.** Telisik berlisensi AGPL-3.0. Kalau konsol dipakai orang lain lewat jaringan, kode
  sumbernya harus tetap tersedia bagi mereka. Repo publik sudah memenuhi syarat itu.

## Kebutuhan VM

| Item | Minimum |
| --- | --- |
| OS | Ubuntu 22.04 atau 24.04 (distro lain dengan Docker juga bisa) |
| CPU dan RAM | 2 vCPU, 8 GB RAM |
| Disk | 40 GB kosong |
| Software | Docker Engine 24+, plugin Compose v2 dan buildx (`install.sh` bisa memasangnya) |
| Jaringan | Port 22, 80, 443 terbuka dari luar; port 8787 dan 8788 kosong di host |
| Lainnya | Domain yang diarahkan ke IP VM, atau alamat `IP-dengan-strip.sslip.io` |

Build pertama memakan waktu sekitar 10 menit.

## 1. Pasang Telisik

```bash
git clone https://github.com/alifsuryadi/telisik.git
cd telisik
git checkout feat/mantis-dashboard
./install.sh
```

- Branch `feat/mantis-dashboard` berisi konsol Mantis. Branch `main` masih memakai tampilan lama
  sampai Mantis di-merge.
- Di `install.sh`, pilih **1) all-Docker**. Script membuat `.env` sendiri, termasuk password
  PostgreSQL dan runner token, lalu menyalakan semua container.

Periksa hasilnya:

```bash
docker compose ps
curl -sS http://127.0.0.1:8787/api/health
```

`artex`, `artex-runner` dan `postgres` harus berstatus Up, dua yang terakhir healthy, dan
`/api/health` menjawab `{"ok":true}`.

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
   docker compose logs artex | grep -i "setup token"
   ```

3. Tempel token, lalu buat username dan password admin. Token hanya berlaku sekali. Sesudahnya
   login memakai password itu.

Setup token tidak perlu dikirim ke siapa pun. Siapa pun yang memegangnya sebelum setup selesai bisa
mengklaim konsol, jadi selesaikan langkah ini segera setelah instalasi.

## 5. API key LLM

Masukkan key di **System → LLM** dari dalam konsol. Pakai key milik sendiri dan jangan
membagikannya lewat chat atau email. Konsol tetap bisa dibuka tanpa key, tetapi tugas eksplorasi
belum bisa berjalan.

## 6. Update

```bash
cd telisik
./update.sh
```

`update.sh` menawarkan `git pull --ff-only` (jawab `y`), membangun ulang image dan menyalakan ulang
container. Kalau pull gagal, jangan ikuti saran `git reset --hard origin/main` yang dicetaknya:
perintah itu memindahkan VM ke `main` dan membuang tampilan Mantis. Ganti `main` dengan branch yang
dipakai, misalnya `origin/feat/mantis-dashboard`. Kalau update manual, jalankan
kedua perintah build di [INSTALL.md, Option 2](../INSTALL.md#option-2-docker-compose-manual) lalu
`docker compose up -d`.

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
| Tugas pertama gagal dengan `No such image: artex-egress-proxy:local` | Image sandbox belum dibuat: `docker compose --profile build-only build artex-worker artex-egress-proxy` |
| Container `artex` restart terus | `docker compose logs artex --tail 100`, lalu lihat [INSTALL.md, Troubleshooting](../INSTALL.md#troubleshooting) |
| Setup token hilang | Baca lagi dari log (langkah 4). Kalau setup sudah selesai, pakai password admin |

## Daftar uji setelah instal

1. `docker compose ps`: `artex`, `artex-runner` dan `postgres` berstatus Up.
2. `https://<domain>/` membuka `/setup`, token dari log diterima, akun admin berhasil dibuat.
3. Setelah login, Dasbor menampilkan sapaan "Good …, <username>" dengan label Live oranye.
4. Dari komputer lain, port 8787 tidak bisa dibuka (`curl -m 5 http://<IP>:8787` gagal) dan hanya
   443 yang melayani konsol.
5. Setelah API key dimasukkan, buat satu tugas ke target lab yang diizinkan dan pastikan aktivitas
   muncul di Activity feed.

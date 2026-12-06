# Deploying on two servers

```
 Customers ──https──> Server B  shop.yourdomain.com   (frontend: static files, nginx)
                          │  calls API + websockets
                          ▼
                      Server A  api.yourdomain.com    (backend: Node + MySQL + uploads, nginx + PM2)
```
You need: 2 Ubuntu 22.04/24.04 servers (a 1 GB VPS each is enough to start), a domain, and two DNS **A records**
(`api` -> Server A IP, `shop` -> Server B IP). HTTPS is required (a https page cannot call an http API).

## Server A – backend + database
```bash
sudo apt update && sudo apt install -y nginx mysql-server build-essential python3 git curl ufw
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
sudo npm i -g pm2

# firewall: only SSH and web. MySQL (3306) and Node (4000) stay private.
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```
**Database** (create a dedicated user, do not use root):
```bash
sudo mysql
  CREATE USER 'coffee'@'localhost' IDENTIFIED BY 'A-STRONG-PASSWORD';
  GRANT ALL PRIVILEGES ON coffee_house.* TO 'coffee'@'localhost';
  EXIT;
# upload the project (git clone / scp), then:
cd coffee-house && sudo mysql < database/schema.sql
```
(run `schema.sql` on a fresh server – it already contains every migration)

**Backend**
```bash
cd backend && cp .env.example .env && nano .env
#   DB_USER=coffee   DB_PASSWORD=A-STRONG-PASSWORD   DB_NAME=coffee_house
#   JWT_SECRET=<run: openssl rand -hex 32>
#   CLIENT_URL=https://shop.yourdomain.com
npm install --omit=dev
npm run seed                      # creates demo accounts – see "Security" below
pm2 start server.js --name coffee-api && pm2 save && pm2 startup   # restarts after reboot
```
**nginx** – `/etc/nginx/sites-available/coffee-api` (then `ln -s` into `sites-enabled`):
```nginx
server {
  server_name api.yourdomain.com;
  client_max_body_size 5m;                     # image uploads
  location / {
    proxy_pass http://127.0.0.1:4000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;    # websockets (live order alerts)
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```
```bash
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d api.yourdomain.com
curl https://api.yourdomain.com/api/categories      # should return JSON
```

## Server B – frontend
Build **on your own computer** (or on the server) with the API address baked in:
```bash
cd frontend
echo "VITE_API_URL=https://api.yourdomain.com" > .env.production
npm install && npm run build            # creates the dist/ folder
scp -r dist/* user@SERVER_B_IP:/var/www/coffee-house/
```
On Server B: `sudo apt install -y nginx` and `/etc/nginx/sites-available/coffee-shop`:
```nginx
server {
  server_name shop.yourdomain.com;
  root /var/www/coffee-house;
  index index.html;
  location / { try_files $uri /index.html; }          # React routes (/cart, /admin ...)
  location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; }
}
```
```bash
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d shop.yourdomain.com
```
*No second VPS?* The `dist/` folder can instead go to Netlify / Cloudflare Pages / Vercel (free). The `_redirects` file is already included.

## Security checklist (before real customers)
1. `npm run seed` creates accounts with **public passwords** (`admin@coffee.test / Admin12345`...). Log in as admin ->
   **Users** -> create your own admin with a strong password, then **Disable** all `@coffee.test` accounts.
2. Strong `JWT_SECRET`; `.env` never uploaded to git. 3. Keep MySQL on localhost only. 4. Keep `ufw` on.
5. Replace the bank QR / name in `frontend/public/aba-qr.png` if it changes, and check each QR payment in the bank app.

## Backups (Server A)
```bash
# daily 2am: database + uploaded product photos (crontab -e)
0 2 * * * mysqldump coffee_house | gzip > /root/backup/db-$(date +\%F).sql.gz && tar czf /root/backup/uploads-$(date +\%F).tgz -C /home/USER/coffee-house/backend uploads
```
Copy backups off the server regularly (another machine or cloud storage).

## Updating later
Backend: upload files -> `npm install --omit=dev` -> `pm2 restart coffee-api`.
Frontend: `npm run build` -> upload `dist/*` again. Database changes: run the new `database/migration_*.sql` once.

---

# Deploying on ONE server (simplest)

```
 Customers ──https──> yourdomain.com ──> nginx ─┬─ /            -> React files (static)
                                                 ├─ /api, /uploads, /socket.io -> Node :4000
                                                 └─ MySQL (localhost only)
```
Everything lives on one domain, so the frontend needs **no** `VITE_API_URL` (leave it empty) and there are no CORS problems.
Needs: 1 Ubuntu 22.04/24.04 VPS (2 GB RAM recommended; with 1 GB build the frontend on your own PC), one domain with an **A record** pointing to the server IP.

```bash
# 1. packages + firewall
sudo apt update && sudo apt install -y nginx mysql-server build-essential python3 unzip curl ufw
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
sudo npm i -g pm2
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable

# 2. database (dedicated user, not root)
sudo mysql
  CREATE USER 'coffee'@'localhost' IDENTIFIED BY 'A-STRONG-PASSWORD';
  GRANT ALL PRIVILEGES ON coffee_house.* TO 'coffee'@'localhost';
  EXIT;

# 3. upload the project from your PC, then on the server:
#    (PC)     scp coffee-house.zip USER@SERVER_IP:~
unzip coffee-house.zip && cd coffee-house
sudo mysql < database/schema.sql            # fresh install: already includes all migrations

# 4. backend
cd backend && cp .env.example .env && nano .env
#   DB_USER=coffee  DB_PASSWORD=A-STRONG-PASSWORD  DB_NAME=coffee_house
#   JWT_SECRET=<openssl rand -hex 32>    CLIENT_URL=https://yourdomain.com
npm install --omit=dev && npm run seed
pm2 start server.js --name coffee-api && pm2 save && pm2 startup     # run the command pm2 prints

# 5. frontend (leave VITE_API_URL empty)
cd ../frontend && npm install && npm run build
sudo mkdir -p /var/www/coffee-house && sudo cp -r dist/* /var/www/coffee-house/
```
**nginx** – `/etc/nginx/sites-available/coffee` (then `sudo ln -s` it into `sites-enabled`, remove `default`):
```nginx
server {
  server_name yourdomain.com www.yourdomain.com;
  client_max_body_size 5m;
  root /var/www/coffee-house;
  index index.html;

  location ~ ^/(api|uploads|socket\.io)/ {
    proxy_pass http://127.0.0.1:4000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;       # websockets
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; }
  location / { try_files $uri /index.html; }
}
```
```bash
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com
```
Test: open `https://yourdomain.com` (menu loads) and `https://yourdomain.com/api/categories` (JSON). Then do the **Security checklist** and **Backups** above.
Update later: upload new files -> backend `pm2 restart coffee-api` -> frontend `npm run build` + `sudo cp -r dist/* /var/www/coffee-house/`.

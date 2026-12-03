# Proyecto final — Pasos para la pareja (actualizado)

## Quién hace qué

| Persona | Host (sistema principal) | Máquina virtual |
|---|---|---|
| **Tú (Cristian)** | **CachyOS** | **Windows Server** |
| **Dany (compañero)** | **CachyOS** (Arch) | **Ubuntu Server** |

Juntos = **2 VMs** (cumple la guía: 1 Windows + 1 Linux).

### Los 5 servicios (van en la Ubuntu Server de Dany)

| # | Servicio | Categoría guía |
|---|---|---|
| 1 | **Nginx + WordPress** | WEB |
| 2 | **SFTP** | Archivos (no NFS) |
| 3 | **PostgreSQL** | Bases de datos |
| 4 | **XRDP** | Escritorio remoto |
| 5 | **Rocket.Chat** | Comunicación |

La guía pide **al menos 4**; con Rocket.Chat cubren también Comunicación.  
Tú demuestras interoperabilidad desde **Windows Server** (y opcional desde tu CachyOS).

### IPs actuales (red escuela `10.27.x.x`)
| Equipo | IP |
|---|---|
| CachyOS Cristian (`wlan0`) | `10.27.216.27` |
| Windows Server (Cristian) | `10.27.218.164` |
| CachyOS Dany (`wlan0`) | `10.27.216.117` |
| Ubuntu Server (Dany) | debe ser `10.27.x.x` en **Bridge** (NO `192.168.122.x`) |

> Si Ubuntu sigue en `192.168.122.32`, está en NAT: cámbienla a Bridge antes de los servicios.  
> Abajo se usa `<IP-Ubuntu>` = la IP Bridge real de Dany.

---

# FASE 0 — Crear las VMs

## A) Cristian (CachyOS) — Windows Server

1. Abre VirtualBox.
2. Nueva VM:
   - Nombre: `WindowsServer-Interop`
   - Tipo: Microsoft Windows / Windows Server 2022 (o 2019)
   - RAM: **mínimo 4 GB** (mejor 6–8)
   - Disco: **40 GB+**
3. Instala Windows Server, crea usuario Admin, anota contraseña.
4. **Apaga** la VM.

### Red Bridge
5. Configuración → Red → Adaptador 1 → **Adaptador puente**
6. Nombre: tu Wi‑Fi/Ethernet real de CachyOS
7. Enciende la VM.

### IP y ping
```powershell
ipconfig
```
Anota la IPv4 activa (ej. `192.168.1.55`). Si hay 2 Ethernet, usa la que tenga IP de tu LAN (no `169.254.x.x`).

Permitir ping (PowerShell Admin):
```powershell
netsh advfirewall firewall add rule name="ICMP Allow" protocol=icmpv4:8,any dir=in action=allow
```

---

## B) Dany (CachyOS) — Ubuntu Server

1. Abre VirtualBox en su CachyOS.
2. Nueva VM:
   - Nombre: `UbuntuServer-Interop`
   - Tipo: Linux / Ubuntu (64-bit)
   - RAM: **mínimo 2 GB** (mejor 4)
   - Disco: **25–40 GB**
   - ISO: Ubuntu Server 22.04 o 24.04
3. Durante el install: activa **OpenSSH server**, crea usuario/contraseña — **anótenla**.
4. **Apaga** la VM.

### Red Bridge
5. Settings → Network → Adapter 1 → **Bridged Adapter**
6. Name: su Wi‑Fi/Ethernet real de CachyOS
7. Enciende la VM.

### IP en Ubuntu
```bash
ip -br a
```
Anota la IP (ej. `192.168.1.54`).

(Opcional) IP fija con netplan — mira el nombre de interfaz con `ip -br a` (puede ser `ens33`, `enp0s3`, etc.):

```bash
sudo nano /etc/netplan/00-installer-config.yaml
```

Ejemplo:
```yaml
network:
  version: 2
  ethernets:
    ens33:
      dhcp4: false
      addresses: [192.168.1.54/24]
      routes:
        - to: default
          via: 192.168.1.1
      nameservers:
        addresses: [1.1.1.1, 8.8.8.8]
```

```bash
sudo netplan apply
ip -br a
```

### SSH
```bash
sudo systemctl enable --now ssh
sudo systemctl status ssh
```

---

# FASE 1 — Misma red y ping

## Condición
- Ambos hosts CachyOS en la **misma Wi‑Fi** (o hotspot compartido).
- Ambas VMs en **Bridge**.

## Tabla de IPs

| Equipo | IP |
|---|---|
| Ubuntu Server (Dany) | ________________ |
| Windows Server (Cristian) | ________________ |
| CachyOS Cristian | ________________ |
| CachyOS Dany | ________________ |
| Gateway | ________________ |

## Pruebas

**Desde Ubuntu (Dany):**
```bash
ping -c 3 192.168.1.1
ping -c 3 <IP-Windows-Server>
```

**Desde Windows Server (Cristian):**
```powershell
ping 192.168.1.1
ping <IP-Ubuntu>
```

**Desde cada CachyOS (host):**
```bash
ping -c 3 <IP-Ubuntu>
ping -c 3 <IP-Windows-Server>
```

### Capturas de esta fase
- Bridge en VirtualBox (ambos)
- `ip -br a` / `ipconfig`
- Ping Ubuntu ↔ Windows Server OK

**No instalen servicios si el ping entre VMs falla.**

### Si falla
| Problema | Solución |
|---|---|
| NAT en vez de Bridge | Cambiar a Bridge |
| Distinta Wi‑Fi | Misma red / hotspot |
| Wi‑Fi aísla clientes | Hotspot del celular |
| Windows no responde ping | Regla ICMP |
| `DUP!` / Redirect | Suele ser ruido de Bridge+Wi‑Fi; si hay 0% pérdida, pueden seguir |

---

# FASE 2 — Los 4 servicios

> Todo se instala en **Ubuntu Server (Dany)**.  
> Cristian prueba desde **Windows Server**.

---

## Servicio 1 — Nginx + WordPress

### En Ubuntu (Dany)
```bash
sudo apt update
sudo apt install -y nginx mysql-server php-fpm php-mysql php-xml php-gd php-curl php-mbstring unzip curl

sudo mysql -e "CREATE DATABASE wordpress DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
sudo mysql -e "CREATE USER 'wpuser'@'localhost' IDENTIFIED BY 'WpPass123!';"
sudo mysql -e "GRANT ALL PRIVILEGES ON wordpress.* TO 'wpuser'@'localhost'; FLUSH PRIVILEGES;"

cd /tmp
curl -LO https://wordpress.org/latest.tar.gz
sudo tar -xzf latest.tar.gz -C /var/www/
sudo chown -R www-data:www-data /var/www/wordpress

php -v
ls /run/php/
```

Crear sitio (ajusta `php8.3-fpm.sock` a tu versión):

```bash
sudo tee /etc/nginx/sites-available/wordpress >/dev/null <<'EOF'
server {
    listen 80;
    server_name _;
    root /var/www/wordpress;
    index index.php;

    location / {
        try_files $uri $uri/ /index.php?$args;
    }

    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
    }
}
EOF

sudo ln -sf /etc/nginx/sites-available/wordpress /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx

sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw --force enable

# Verificar en la propia Ubuntu
curl -I http://127.0.0.1
sudo ss -tlnp | grep ':80'
```

Debe escuchar en `0.0.0.0:80` y `curl` debe dar `200` o redirección.

### Prueba (Cristian en Windows Server)
1. Navegador → `http://<IP-Ubuntu>`
2. Instalar WordPress:
   - DB: `wordpress`
   - User: `wpuser`
   - Pass: `WpPass123!`
   - Host: `localhost`
3. Crear admin, login, publicar un post  
**Capturas:** instalador + login desde Windows

---

## Servicio 2 — SFTP (archivos; NO NFS)

### En Ubuntu (Dany)
```bash
sudo systemctl enable --now ssh
sudo ufw allow 22/tcp
sudo mkdir -p /srv/compartido
sudo chown $USER:$USER /srv/compartido
echo "hola desde Ubuntu $(date)" > /srv/compartido/prueba.txt
```

### Prueba (Cristian en Windows Server)
1. Instalar **WinSCP**
2. Protocolo: **SFTP**
3. Host: IP Ubuntu, usuario/pass de Ubuntu
4. Bajar `prueba.txt` y subir un archivo de Windows  
**Capturas:** transferencia bidireccional

---

## Servicio 3 — PostgreSQL

### En Ubuntu (Dany)
```bash
sudo apt install -y postgresql postgresql-contrib
sudo systemctl enable --now postgresql

sudo -u postgres psql <<'SQL'
CREATE USER interop WITH PASSWORD 'PgPass123!';
CREATE DATABASE taller OWNER interop;
\c taller
CREATE TABLE alumnos (id serial PRIMARY KEY, nombre text);
INSERT INTO alumnos (nombre) VALUES ('Cristian'), ('Dany');
GRANT ALL ON ALL TABLES IN SCHEMA public TO interop;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO interop;
SQL

echo "host all all 192.168.0.0/16 md5" | sudo tee -a /etc/postgresql/*/main/pg_hba.conf
sudo sed -i "s/^#\?listen_addresses.*/listen_addresses = '*'/" /etc/postgresql/*/main/postgresql.conf
sudo systemctl restart postgresql
sudo ufw allow 5432/tcp
```

### Prueba (Cristian en Windows Server)
1. Instalar **DBeaver** o pgAdmin
2. Host = IP Ubuntu, puerto `5432`, DB `taller`, user `interop`, pass `PgPass123!`
3. Ejecutar:
```sql
SELECT * FROM alumnos;
```
**Capturas:** conexión + SELECT

---

## Servicio 4 — XRDP

### En Ubuntu (Dany)
```bash
sudo apt install -y xrdp xfce4 xfce4-goodies
echo xfce4-session > ~/.xsession
sudo systemctl enable --now xrdp
sudo ufw allow 3389/tcp
```

### Prueba (Cristian en Windows Server)
1. Escritorio remoto (`mstsc`)
2. Equipo = IP Ubuntu
3. Login con usuario Linux  
**Capturas:** escritorio Ubuntu desde Windows

Si pantalla negra:
```bash
echo xfce4-session > ~/.xsession
sudo systemctl restart xrdp
```

---

## Servicio 5 — Rocket.Chat (comunicación)

Chat en tiempo real entre Cristian (Windows Server / CachyOS) y Dany (Ubuntu / CachyOS).

### En Ubuntu (Dany) — instalación con Docker (más simple)

```bash
sudo apt update
sudo apt install -y docker.io docker-compose-v2
sudo systemctl enable --now docker
sudo usermod -aG docker $USER
# cierra sesión SSH/consola y vuelve a entrar para que aplique el grupo docker
```

Crear carpeta y `docker-compose.yml`:

```bash
mkdir -p ~/rocketchat && cd ~/rocketchat
sudo tee docker-compose.yml >/dev/null <<'EOF'
services:
  mongodb:
    image: mongodb/mongodb-community-server:7.0-ubuntu2204
    restart: unless-stopped
    volumes:
      - mongodb_data:/data/db

  rocketchat:
    image: registry.rocket.chat/rocketchat/rocket.chat:latest
    restart: unless-stopped
    depends_on:
      - mongodb
    environment:
      ROOT_URL: http://<IP-Ubuntu>:3000
      PORT: 3000
      MONGO_URL: mongodb://mongodb:27017/rocketchat
      MONGO_OPLOG_URL: mongodb://mongodb:27017/local
    ports:
      - "3000:3000"

volumes:
  mongodb_data:
EOF
```

> Pon en `ROOT_URL` la IP Bridge real de Ubuntu (ej. `http://10.27.218.xx:3000`).

```bash
sudo docker compose up -d
sudo ufw allow 3000/tcp
sudo docker compose ps
```

Espera 1–2 minutos la primera vez (baja imágenes).

### Prueba de interoperabilidad
1. **Desde Windows Server (Cristian):** navegador → `http://<IP-Ubuntu>:3000`
2. Crear el primer usuario admin en el wizard de Rocket.Chat
3. **Desde el CachyOS de Dany** (o su host): abrir la misma URL y registrar otro usuario
4. Enviar mensajes entre ambos  

**Capturas:** wizard/admin, chat con mensaje de Cristian y de Dany.

### Si Docker Compose falla
Alternativa rápida con snap (en Ubuntu):
```bash
sudo snap install rocketchat-server
# Luego abrir http://<IP-Ubuntu>:3000
sudo ufw allow 3000/tcp
```

---

# FASE 3 — Demo y documentación

## Demo (mínimo 2 servicios) — sugerencia fuerte
1. Mostrar ping Ubuntu ↔ Windows Server  
2. **WordPress** abierto desde Windows Server  
3. **Rocket.Chat** con chat en vivo entre ustedes (queda muy claro en la demo)  


## Entregable Word
- Topología: Cristian = CachyOS + Windows Server; Dany = CachyOS + Ubuntu Server  
- IPs fijas / Bridge  
- Instalación de cada servicio + capturas  
- Pruebas cruzadas Windows → Ubuntu  
- Fallos y soluciones (ej. Nginx apagado → `systemctl enable --now nginx`)

---

# Checklist del día

### Primero (red)
- [ ] Cristian: Windows Server Bridge + IP + ICMP  
- [ ] Dany: Ubuntu Server Bridge + IP + SSH  
- [ ] Misma Wi‑Fi/hotspot  
- [ ] Ping entre VMs + capturas  

### Servicios (en Ubuntu)
- [ ] WordPress (Nginx corriendo, prueba desde Windows)  
- [ ] SFTP (WinSCP)  
- [ ] PostgreSQL (DBeaver)  
- [ ] XRDP (mstsc)  
- [ ] Rocket.Chat (`http://<IP-Ubuntu>:3000` chat entre ambos)  

### Cierre
- [ ] Capturas finales  
- [ ] Reporte Word  

---

## Contraseñas de lab (cámbienlas si quieren)

| Servicio | Usuario | Password |
|---|---|---|
| WordPress DB | `wpuser` | `WpPass123!` |
| PostgreSQL | `interop` | `PgPass123!` |
| SFTP / XRDP | usuario Ubuntu de Dany | su password |

---

**Ahora:** confirmen FASE 0+1 con IPs actuales (ping Ubuntu ↔ Windows).  
Luego Dany levanta WordPress en Ubuntu y Cristian abre `http://<IP-Ubuntu>` desde Windows Server.

# Proyecto final — Pasos para la pareja

## Quién hace qué

| Persona | Sistema principal (host) | Máquina virtual |
|---|---|---|
| **Tú (Cristian)** | CachyOS | **Windows Server** |
| **Compañero** | Windows | **Kali Linux** |

Juntos = **2 VMs** (cumple la guía: 1 Windows + 1 Linux).  
**Kali** concentra los 4 servicios; **Windows Server** (y ambos hosts) los prueban.

### Los 4 servicios (en la VM Kali del compañero)
1. Nginx + WordPress  
2. SFTP  
3. PostgreSQL  
4. XRDP  

> Kali es Debian (usa `apt` como Ubuntu). Diferencias importantes: suele traer escritorio, y la red se maneja con **NetworkManager** (`nmcli`), no con netplan.

---

# FASE 0 — Preparar las VMs (cada quien en su PC)

## A) Tú (CachyOS) — crear Windows Server

1. Abre VirtualBox (o VMware).
2. Nueva VM:
   - Nombre: `WindowsServer-Interop`
   - Tipo: Microsoft Windows / Windows 2022 (o 2019)
   - RAM: **mínimo 4 GB** (mejor 6–8)
   - Disco: **40 GB** o más
   - ISO de Windows Server (Eval está bien)
3. Instala Windows Server hasta llegar al escritorio/Admin.
4. Crea un usuario administrador y anota usuario/contraseña.
5. **Apaga** la VM.

### Red Bridge (obligatorio)
6. VM apagada → **Configuración → Red → Adaptador 1**
7. Conectado a: **Adaptador puente (Bridged)**
8. Nombre: tu Wi‑Fi/Ethernet real de CachyOS
9. Guarda y **enciende** la VM.

### IP en Windows Server
10. En la VM, abre CMD o PowerShell:
```powershell
ipconfig
```
11. Anota la **IPv4** (ejemplo: `192.168.1.60`).
12. (Recomendado) Fijar IP:
    - Configuración → Red → Adaptador → Propiedades → IPv4
    - IP fija, máscara `255.255.255.0`, gateway = IP del router, DNS `1.1.1.1` o el del router

### Firewall Windows (para ping)
13. PowerShell como Admin:
```powershell
netsh advfirewall firewall add rule name="ICMP Allow" protocol=icmpv4:8,any dir=in action=allow
```

---

## B) Compañero (Windows host) — crear Kali Linux

1. Abre VirtualBox en su Windows.
2. Descarga ISO oficial de Kali (o la imagen prebuilt VirtualBox `.ova` de kali.org — más fácil).
3. Si crea VM manual:
   - Nombre: `Kali-Interop`
   - Tipo: Linux / Debian (64-bit)
   - RAM: **mínimo 2 GB** (mejor **4 GB**)
   - Disco: **40 GB** o más
   - Habilitar PAE/NX si VirtualBox lo pide
4. Instala Kali (o importa el `.ova`), crea usuario/contraseña — **anótenla**  
   (en muchas imágenes el usuario por defecto es `kali`).
5. **Apaga** la VM.

### Red Bridge
6. VM apagada → Settings → Network → Adapter 1  
7. Attached to: **Bridged Adapter**  
8. Name: la Wi‑Fi/Ethernet real de su PC Windows  
9. Enciende la VM.

### IP en Kali
10. En terminal:
```bash
ip -br a
```
11. Anota la IP (ejemplo: `192.168.1.50`).

12. (Recomendado) IP fija con NetworkManager — primero mira el nombre de la interfaz (`eth0`, `eth1`, `ens33`…):
```bash
ip -br a
nmcli device status
```
Ejemplo fijando `eth0` a `192.168.1.50` (ajusten gateway a su router):
```bash
sudo nmcli con mod "Wired connection 1" \
  ipv4.addresses 192.168.1.50/24 \
  ipv4.gateway 192.168.1.1 \
  ipv4.dns "1.1.1.1 8.8.8.8" \
  ipv4.method manual

# Si el nombre de la conexión es otro, listar con:
nmcli con show

sudo nmcli con up "Wired connection 1"
ip -br a
```

### SSH en Kali (necesario para SFTP)
```bash
sudo systemctl enable --now ssh
sudo systemctl status ssh
```

---

# FASE 1 — Misma red y ping (los dos juntos)

## Condición
- Ambos hosts en la **misma Wi‑Fi** (o un hotspot compartido del celular).
- Ambas VMs en **Bridge**.

## Tabla de IPs (llenenla)

| Equipo | IP |
|---|---|
| Kali Linux (compañero) | ________________ |
| Windows Server (tú) | ________________ |
| Host CachyOS (tú) | ________________ |
| Host Windows (compañero) | ________________ |
| Gateway/router | ________________ |

## Pruebas (en este orden)

### 1) Dentro de cada VM → gateway
**Kali:**
```bash
ping -c 3 192.168.1.1
```
**Windows Server:**
```powershell
ping 192.168.1.1
```

### 2) Kali ↔ Windows Server (lo más importante)
**Desde Kali (compañero):**
```bash
ping -c 3 <IP-Windows-Server>
```
**Desde Windows Server (tú):**
```powershell
ping <IP-Kali>
```

### 3) Hosts ↔ VMs
**Desde tu CachyOS:**
```bash
ping -c 3 <IP-Kali>
ping -c 3 <IP-Windows-Server>
```
**Desde el Windows del compañero:**
```powershell
ping <IP-Kali>
ping <IP-Windows-Server>
```

### Capturas obligatorias de esta fase
- Bridge de cada VirtualBox  
- `ip -br a` (Kali) / `ipconfig` (Windows Server)  
- Ping Kali ↔ Windows Server OK  

**No pasen a servicios si el ping entre las 2 VMs falla.**

### Si falla el ping
| Problema | Qué hacer |
|---|---|
| VMs en NAT | Cambiar a Bridge |
| Distinta Wi‑Fi | Misma red o hotspot |
| Wi‑Fi aísla clientes | Hotspot del celular |
| Windows no responde ping | Regla ICMP del Paso A.13 |
| IPs distintas (ej. 192.168.1.x vs 192.168.0.x) | Misma subred |

---

# FASE 2 — Servicios (compañero en Kali; tú pruebas desde Windows Server)

> Todo esto se instala en **Kali**.  
> Tú demuestras interoperabilidad desde **Windows Server**.

## Servicio 1 — Nginx + WordPress

### En Kali (compañero)
```bash
sudo apt update
sudo apt install -y nginx default-mysql-server php-fpm php-mysql php-xml php-gd php-curl php-mbstring unzip curl

# Si default-mysql-server falla, prueba:
# sudo apt install -y mariadb-server

sudo mysql -e "CREATE DATABASE wordpress DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
sudo mysql -e "CREATE USER 'wpuser'@'localhost' IDENTIFIED BY 'WpPass123!';"
sudo mysql -e "GRANT ALL PRIVILEGES ON wordpress.* TO 'wpuser'@'localhost'; FLUSH PRIVILEGES;"

cd /tmp
curl -LO https://wordpress.org/latest.tar.gz
sudo tar -xzf latest.tar.gz -C /var/www/
sudo chown -R www-data:www-data /var/www/wordpress

php -v   # anotar versión, ej. 8.2 o 8.3
ls /run/php/
```

Crear `/etc/nginx/sites-available/wordpress` (ajusta el socket PHP a lo que salga en `ls /run/php/`):

```nginx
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
        fastcgi_pass unix:/run/php/php8.2-fpm.sock;
    }
}
```

```bash
sudo ln -sf /etc/nginx/sites-available/wordpress /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx

# Firewall (si usan ufw)
sudo apt install -y ufw
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw --force enable
```

### Prueba (tú en Windows Server)
1. Navegador → `http://<IP-Kali>`
2. Completar instalación WordPress (crear admin)
3. Login y publicar un post de prueba  
**Capturas:** sitio desde Windows + login

---

## Servicio 2 — SFTP (archivos; NO usamos NFS)

### En Kali
```bash
sudo systemctl enable --now ssh
sudo ufw allow 22/tcp
sudo mkdir -p /srv/compartido
sudo chown $USER:$USER /srv/compartido
echo "hola desde Kali $(date)" > /srv/compartido/prueba.txt
```

### Prueba (tú en Windows Server)
1. Instalar **WinSCP**
2. Protocolo SFTP, host = IP Kali, usuario/pass de Kali
3. Descargar `prueba.txt` y subir un archivo desde Windows  
**Capturas:** transferencia en ambos sentidos

---

## Servicio 3 — PostgreSQL

### En Kali
```bash
sudo apt install -y postgresql postgresql-contrib
sudo systemctl enable --now postgresql

sudo -u postgres psql <<'SQL'
CREATE USER interop WITH PASSWORD 'PgPass123!';
CREATE DATABASE taller OWNER interop;
\c taller
CREATE TABLE alumnos (id serial PRIMARY KEY, nombre text);
INSERT INTO alumnos (nombre) VALUES ('Cristian'), ('Companero');
GRANT ALL ON ALL TABLES IN SCHEMA public TO interop;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO interop;
SQL

echo "host all all 192.168.0.0/16 md5" | sudo tee -a /etc/postgresql/*/main/pg_hba.conf
sudo sed -i "s/^#\?listen_addresses.*/listen_addresses = '*'/" /etc/postgresql/*/main/postgresql.conf
sudo systemctl restart postgresql
sudo ufw allow 5432/tcp
```

### Prueba (tú en Windows Server)
1. Instalar **DBeaver** o pgAdmin  
2. Host = IP Kali, puerto 5432, DB `taller`, user `interop`, pass `PgPass123!`  
3. Ejecutar:
```sql
SELECT * FROM alumnos;
```
**Capturas:** conexión + resultado del SELECT

---

## Servicio 4 — XRDP

> Kali ya trae escritorio (XFCE/GNOME/KDE según ISO). XRDP permite controlarlo desde Windows.

### En Kali
```bash
sudo apt install -y xrdp
echo xfce4-session > ~/.xsession   # si usan XFCE; si es otro DE, ajustar
sudo systemctl enable --now xrdp
sudo ufw allow 3389/tcp
```

Si al conectar sale pantalla negra, prueba:
```bash
sudo apt install -y xfce4 xfce4-goodies
echo xfce4-session > ~/.xsession
sudo systemctl restart xrdp
```

### Prueba (tú en Windows Server)
1. **Escritorio remoto** (`mstsc`)
2. Equipo = IP Kali
3. Login con usuario Kali  
**Capturas:** escritorio Kali visto desde Windows Server

---

# FASE 3 — Demo y documentación

## Demo (al menos 2 servicios)
1. Mostrar ping entre Kali ↔ Windows Server  
2. **WordPress** abierto desde Windows Server  
3. **XRDP** o **SFTP** en vivo  

## Entregable Word
- IPs y topología (tú = Windows Server; compañero = Kali)  
- Instalación de cada servicio + capturas  
- Pruebas desde Windows → Kali  
- Fallos y soluciones  

---

# Orden del día (checklist)

### Primero
- [ ] Tú: Windows Server en Bridge + IP + ICMP  
- [ ] Compañero: Kali en Bridge + IP + SSH  
- [ ] Misma Wi‑Fi/hotspot  
- [ ] Ping bidireccional entre VMs + capturas  

### Después
- [ ] WordPress  
- [ ] SFTP  
- [ ] PostgreSQL  
- [ ] XRDP  
- [ ] Capturas finales + Word  

---

**Ahora:** hagan solo **FASE 0 + FASE 1**.  
Cuando tengan ping Kali ↔ Windows Server, avísame con las IPs y seguimos con WordPress.

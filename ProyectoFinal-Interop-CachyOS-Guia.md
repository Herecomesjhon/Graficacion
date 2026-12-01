# PROYECTO FINAL — Taller de Sistemas Operativos A
## Interoperabilidad (Unidad 4) — Guía de equipo

| | |
|---|---|
| **Equipo** | Cristian Muñoz Hinojosa (23121073) + Dany |
| **Host Cristian** | CachyOS → VM **Windows Server** |
| **Host Dany** | CachyOS (Arch) → VM **Ubuntu Server** |
| **Meta extra** | Conectividad entre las 2 VMs (Bridge) |

---

## 1. Qué pide la guía (resumen)

- 2 máquinas virtuales: **1 Linux + 1 Windows**
- Red en **Bridge** o NAT (aquí usamos **Bridge** para ver al compañero)
- `ping` entre sistemas
- **4 servicios** funcionales
- Autenticación básica
- Documentación con capturas + demo de al menos **2 servicios**

### Qué NO vamos a repetir
| Ya usado | Por qué se evita |
|---|---|
| **NFS** | Ya lo usaron en prácticas anteriores |
| **WireGuard** | Ya fue la Práctica 4 (VPN) |

---

## 2. Topología recomendada

```
                    [ Router / Wi‑Fi / hotspot del equipo ]
                                      |
          +---------------------------+---------------------------+
          |                                                       |
   PC Cristian (CachyOS)                                 PC Compañero
          |                                                       |
   +------+------+                                         (su host +
   |             |                                          sus VMs)
 Ubuntu      Windows
 Server       Server
 (servicios) (cliente +
              demo)
```

**Idea:** Ubuntu Server (VM de Dany) concentra los 4 servicios. Windows Server (VM de Cristian) actúa como cliente (navegador, WinSCP, escritorio remoto, cliente SQL).  
Pasos detallados por persona: ver `ProyectoFinal-Pasos-Pareja.md`.

### Por qué Bridge (no NAT)
- Con **NAT**, las VMs casi no son visibles desde otra PC física.
- Con **Bridge**, cada VM obtiene IP de la misma red LAN y el compañero puede hacer `ping` y usar los servicios.

---

## 3. Los 4 servicios elegidos (sin NFS / sin WireGuard)

| # | Categoría guía | Servicio | Rol | Demo de interoperabilidad |
|---|---|---|---|---|
| 1 | WEB | **Nginx + WordPress** | En Ubuntu Server (Dany) | Abrir el sitio desde Windows Server |
| 2 | Archivos | **SFTP** (OpenSSH) | En Ubuntu Server | Subir/bajar archivos con WinSCP (sustituye NFS) |
| 3 | Bases de datos | **PostgreSQL** | En Ubuntu Server | Conectar con DBeaver/pgAdmin desde Windows |
| 4 | Escritorio remoto | **XRDP** | En Ubuntu Server | Controlar Ubuntu desde Windows (RDP) |
| 5 | Comunicación | **Rocket.Chat** | En Ubuntu Server | Chat entre Cristian y Dany en el puerto 3000 |

**Autenticación básica (cumple el objetivo de seguridad):**
- WordPress: usuario admin
- SFTP: usuario Linux + contraseña o clave SSH
- PostgreSQL: rol con password
- XRDP: login de sesión Linux

> Si el profesor acepta un quinto servicio opcional para unir las dos PCs cuando no estén en la misma LAN: **OpenVPN** (está en la lista y no es WireGuard). Con Bridge + misma red no es obligatorio.

---

## 4. Plan de IPs fijas (ejemplo — ajústenlo a su LAN)

Anota la IP de tu red real con:

```bash
ip -br a
```

Ejemplo si tu LAN es `192.168.1.0/24`:

| Equipo | IP fija sugerida | Notas |
|---|---|---|
| Gateway / router | `192.168.1.1` | El de su casa/lab |
| Host CachyOS | DHCP o fija | No obligatorio fijarla |
| **Ubuntu Server (VM)** | `192.168.1.50` | Servidor de servicios |
| **Windows Server (VM)** | `192.168.1.60` | Cliente principal |
| PC del compañero | DHCP o fija | Debe estar en la **misma subred** |

Máscara típica: `255.255.255.0`  
DNS: el del router o `1.1.1.1`

---

## 5. Paso 0 — VirtualBox/VMware en CachyOS

### 5.1 Red Bridge en VirtualBox
1. Selecciona cada VM → **Configuración → Red**
2. Adaptador 1: **Habilitado**
3. Conectado a: **Adaptador puente (Bridged)**
4. Nombre: tu Wi‑Fi/Ethernet real (la interfaz que tiene Internet)
5. Promiscuo: permitir todo (si falla el puente)

Repite en **Ubuntu Server** y **Windows Server**.

### 5.2 Crear las VMs
- **Ubuntu Server 22.04/24.04**: 2 GB RAM mínimo (mejor 4 GB), 2 CPU, 25+ GB disco
- **Windows Server** (2019/2022 Eval): 4 GB RAM mínimo, 2 CPU, 40+ GB disco

Durante el install de Ubuntu Server, activa **OpenSSH** si el instalador lo ofrece.

---

## 6. Paso 1 — Conectividad (obligatorio)

### En Ubuntu Server
```bash
ip -br a
ping -c 3 192.168.1.1
ping -c 3 192.168.1.60
```

### En Windows Server (PowerShell o CMD)
```powershell
ipconfig
ping 192.168.1.50
ping <IP-del-companero>
```

### Desde CachyOS (host)
```bash
ping -c 3 192.168.1.50
ping -c 3 192.168.1.60
```

### Con el compañero
1. Ambos en la **misma Wi‑Fi/LAN** (o un hotspot compartido).
2. Que él haga `ping 192.168.1.50` (tu Ubuntu).
3. Tú haces `ping` a la IP de su host o de su VM.
4. **Captura** los pings exitosos (esto es evidencia clave).

**Si no hace ping entre PCs:**
- Firewall de Windows: permitir ICMPv4
- Confirmar Bridge (no NAT)
- Misma subred (ej. ambos `192.168.1.x`)
- En hoteles/escuelas a veces el Wi‑Fi aísla clientes (AP isolation): usen hotspot del celular

---

## 7. Servicio 1 — Nginx + WordPress (Ubuntu Server)

```bash
sudo apt update
sudo apt install -y nginx mysql-server php-fpm php-mysql php-xml php-gd php-curl php-mbstring unzip curl
```

### Base de datos WordPress
```bash
sudo mysql -e "CREATE DATABASE wordpress DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
sudo mysql -e "CREATE USER 'wpuser'@'localhost' IDENTIFIED BY 'WpPass123!';"
sudo mysql -e "GRANT ALL PRIVILEGES ON wordpress.* TO 'wpuser'@'localhost'; FLUSH PRIVILEGES;"
```

### Descargar WordPress
```bash
cd /tmp
curl -LO https://wordpress.org/latest.tar.gz
sudo tar -xzf latest.tar.gz -C /var/www/
sudo chown -R www-data:www-data /var/www/wordpress
```

### Sitio Nginx (ajusta PHP version: `php8.1-fpm` o `php8.3-fpm`)
```bash
php -v   # mira la versión, ej. 8.3
```

Crea `/etc/nginx/sites-available/wordpress`:

```nginx
server {
    listen 80;
    server_name 192.168.1.50;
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
```

```bash
sudo ln -s /etc/nginx/sites-available/wordpress /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
sudo ufw allow 80/tcp
sudo ufw allow OpenSSH
sudo ufw --force enable
```

### Prueba de interoperabilidad
- Desde **Windows Server**: abrir `http://192.168.1.50` e instalar WordPress (crear admin).
- Desde la **PC del compañero**: abrir la misma URL.
- **Capturas:** instalación, login, página publicada.

---

## 8. Servicio 2 — SFTP (archivos; reemplazo de NFS)

OpenSSH ya suele venir en Ubuntu Server.

```bash
sudo systemctl enable --now ssh
sudo ufw allow 22/tcp
# carpeta compartida de prueba
sudo mkdir -p /srv/compartido
sudo chown $USER:$USER /srv/compartido
echo "hola desde Ubuntu $(date)" > /srv/compartido/prueba.txt
```

### Desde Windows Server
1. Instalar **WinSCP** (o usar OpenSSH Client de Windows).
2. Protocolo: **SFTP**
3. Host: `192.168.1.50`
4. Usuario/contraseña de Ubuntu
5. Subir un archivo y descargar `prueba.txt`

### Desde el compañero
Misma conexión SFTP a `192.168.1.50` (si el firewall/LAN lo permite).

**Capturas:** sesión WinSCP, archivo transferido en ambos sentidos.

---

## 9. Servicio 3 — PostgreSQL (consultas entre plataformas)

```bash
sudo apt install -y postgresql postgresql-contrib
sudo -u postgres psql <<'SQL'
CREATE USER interop WITH PASSWORD 'PgPass123!';
CREATE DATABASE taller OWNER interop;
\c taller
CREATE TABLE alumnos (id serial PRIMARY KEY, nombre text);
INSERT INTO alumnos (nombre) VALUES ('Cristian'), ('Companero');
GRANT ALL ON ALL TABLES IN SCHEMA public TO interop;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO interop;
SQL
```

Permitir conexiones remotas (solo red de lab):

```bash
# pg_hba.conf — agrega al final (ajusta ruta de versión, ej. 16)
echo "host all all 192.168.1.0/24 md5" | sudo tee -a /etc/postgresql/*/main/pg_hba.conf

# postgresql.conf — listen_addresses
sudo sed -i "s/^#listen_addresses = 'localhost'/listen_addresses = '*'/" /etc/postgresql/*/main/postgresql.conf
# si no cambió, edítalo a mano: listen_addresses = '*'

sudo systemctl restart postgresql
sudo ufw allow 5432/tcp
```

### Desde Windows Server
1. Instalar **DBeaver** o **pgAdmin**
2. Host `192.168.1.50`, puerto `5432`, DB `taller`, user `interop`, pass `PgPass123!`
3. Ejecutar:
```sql
SELECT * FROM alumnos;
INSERT INTO alumnos (nombre) VALUES ('Prueba Windows');
SELECT * FROM alumnos;
```

**Capturas:** conexión exitosa + resultado del `SELECT`.

> Cambia las contraseñas de ejemplo antes de exponer la VM fuera de tu lab.

---

## 10. Servicio 4 — XRDP (escritorio remoto cruzado)

```bash
sudo apt install -y xrdp xfce4 xfce4-goodies
echo xfce4-session > ~/.xsession
sudo systemctl enable --now xrdp
sudo ufw allow 3389/tcp
```

### Desde Windows Server
1. Abrir **Escritorio remoto** (`mstsc`)
2. Equipo: `192.168.1.50`
3. Iniciar sesión con usuario Linux

**Capturas:** ventana RDP conectada mostrando el escritorio de Ubuntu.

---

## 11. Checklist de evidencias (para el Word)

### Red / compañero
- [ ] Bridge configurado en ambas VMs (captura VirtualBox)
- [ ] `ip a` / `ipconfig` con IPs fijas
- [ ] `ping` Ubuntu ↔ Windows
- [ ] `ping` hacia/desde la PC del compañero

### Por servicio (instalar + probar)
- [ ] WordPress: install + login desde Windows y desde compañero
- [ ] SFTP: WinSCP subir/bajar archivo
- [ ] PostgreSQL: consulta `SELECT` desde Windows
- [ ] XRDP: sesión remota Windows → Ubuntu

### Fallos y soluciones (obligatorio en el entregable)
Anota cada problema real, por ejemplo:
| Problema | Solución |
|---|---|
| Ping falla entre PCs | Cambiar a Bridge / misma Wi‑Fi / desactivar aislamiento AP |
| WordPress en blanco | Revisar socket PHP-FPM y `nginx -t` |
| WinSCP connection refused | `systemctl status ssh` + `ufw allow 22` |
| PostgreSQL timeout | `listen_addresses`, `pg_hba.conf`, firewall 5432 |
| XRDP pantalla negra | Instalar XFCE y `~/.xsession` |

---

## 12. Demostración (40% de la evaluación)

Preparen **2 servicios** bien fluidos (recomendado):

1. **WordPress**: abrir desde Windows y desde la laptop del compañero la misma URL.
2. **XRDP o SFTP**: mostrar control remoto o transferencia de archivo en vivo.

Guion corto (1–2 min por servicio):
1. Mostrar IP y `ping`
2. Abrir el cliente en Windows
3. Autenticarse
4. Hacer una acción visible (publicar post / transferir archivo / `SELECT` / escritorio remoto)

---

## 13. División sugerida de trabajo en pareja

| Persona | Responsabilidad |
|---|---|
| Cristian (CachyOS) | Crear VMs Bridge, Ubuntu Server, Nginx/WordPress, SFTP, PostgreSQL, XRDP |
| Compañero | Conectarse por red, probar WordPress/SFTP desde su PC, capturas de cliente, apoyar Windows Server |
| Ambos | Documentación, tabla de fallos, ensayo de demo |

---

## 14. Contraseñas de lab (cámbienlas)

| Servicio | Usuario | Password ejemplo |
|---|---|---|
| WordPress DB | `wpuser` | `WpPass123!` |
| WordPress admin | el que creen en el wizard | — |
| SFTP / XRDP | su usuario Ubuntu | su password |
| PostgreSQL | `interop` | `PgPass123!` |

---

## 15. Orden de ejecución (día de lab)

1. Bridge + IPs + ping local  
2. Ping con el compañero  
3. WordPress  
4. SFTP  
5. PostgreSQL  
6. XRDP  
7. Capturas finales + notas de fallos  
8. Ensayo de demo  

Cuando terminen las capturas, se arma el **Word de documentación técnica** al estilo de las prácticas anteriores.

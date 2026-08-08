# Retro Tank Artillery — ONLINE

El clásico juego de artillería de tanques, ahora **online para 2 jugadores** por WebSocket.
El servidor es autoritativo: simula el juego (terreno destructible, turnos, proyectil,
colisiones) y los clientes solo envían sus inputs y renderizan el estado.

## Estructura

```
server.js          Servidor HTTP (Express) + WebSocket (ws) + lógica del juego
public/index.html  Lobby + canvas del juego
public/client.js   Cliente: render, interpolación, envío de inputs
render.yaml        Blueprint para desplegar en Render con 1 clic
```

## Jugar en local

```bash
npm install
npm start
```

Abre **http://localhost:3000** en dos pestañas (o dos dispositivos en la misma red):

- **Partida rápida**: te empareja con el primer jugador que esté esperando.
- **Crear sala**: genera un código de 4 letras para que un amigo se una con **Unirse**.

### Controles

| Tecla | Acción |
|-------|--------|
| ◄ / ► | Mover el tanque |
| ▲ / ▼ | Inclinar el cañón |
| ESPACIO (mantener y soltar) | Cargar potencia y disparar |
| R | Revancha (al terminar la partida) |

## Despliegue en Render (gratis)

1. Sube este proyecto a un repositorio de **GitHub**.
2. Entra en [render.com](https://render.com) → **New → Web Service** → conecta tu repo.
3. Render detecta `render.yaml` automáticamente. Si lo configuras a mano:
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Plan**: Free
4. Pulsa **Deploy**. Obtendrás una URL tipo `https://tu-app.onrender.com` para compartir.

> **Nota**: el plan gratuito de Render "duerme" el servicio tras ~15 min sin tráfico.
> La primera carga después puede tardar ~50 s (cold start). Si quieres evitarlo,
> apunta un monitor gratuito (p. ej. UptimeRobot) a `https://tu-app.onrender.com/health`.

El cliente usa `wss://` automáticamente cuando la página se sirve por HTTPS,
así que no hay que cambiar nada entre local y producción.

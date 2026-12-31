# SHKIBIDI para StarfallEx

El chip incluye 124 perfiles, un selector visual y una simulación adaptada. PAC3 y E2 se usan para solicitar las descargas de modelos y materiales. Los modelos remotos se muestran mediante hologramas de Starfall desde la ruta de caché registrada en los índices.

## Preparación

1. Instalá StarfallEx, Wiremod y PAC3. El servidor debe permitir las funciones de Starfall utilizadas, las solicitudes HTTP y las descargas de PAC3. Para las imágenes del menú, también debe permitir `raw.githubusercontent.com` en la lista de dominios de imágenes de Starfall.
2. Copiá la carpeta completa `starfall` a `garrysmod/data/starfall/skibidi` (el resultado debe ser `skibidi/main.txt` y `skibidi/data/*.txt`). Abrí `skibidi/main.txt` desde el editor de Starfall y subilo al procesador. No pegues solo el contenido de `main.txt` en un chip vacío. Si ya tenías un chip o dupe anterior, volvé a subir el archivo principal para incluir los archivos actualizados.
3. En el editor de PAC3 creá un grupo con una pieza **Model**. Podés usar inicialmente `models/props_c17/FurnitureFridge001a.mdl`. La pieza debe permanecer activa para recibir las URL.
4. Seleccioná esa pieza Model y usá **Tools → copy global id**. Pegá el valor copiado entre las comillas de `LoaderId` en `bridge_e2.txt`. Guardá y compartí el outfit con el mismo propietario que los chips.
5. Pegá `data/e2/bridge_e2.txt` en un chip Expression 2. Conectá las salidas de Starfall a las entradas homónimas **Owner, LoadUrl, ModelPath, Stage y Serial**. Las entradas de Starfall son opcionales. El puente solo cambia el campo Model cuando recibe una URL de descarga. ModelPath se conserva para compatibilidad con las conexiones.
6. Comprobá con otro cliente que PAC3 descargue el ZIP y que la ruta de caché del índice coincida con la creada en su equipo.

No hace falta crear una segunda pieza Model ni copiar otro ID. Si querés evitar ver el modelo de descarga, reducí su escala en PAC3 y comprobá que siga descargando. El ID pertenece a la pieza guardada en tu outfit. Si la recreás, copiá el ID nuevo.

## Selector

Escribí `/shk menu` en el chat para abrir o cerrar el HUD. Elegí una tarjeta, pulsá **Aplicar perfil** y después **Crear NPC** o **Controlar**. **Soltar** termina el control y **Retirar** elimina el NPC activo. Las tarjetas sin imagen muestran un marcador. Si falla la descarga de imágenes, los nombres siguen disponibles.

Para filtrar por nombre o clase, escribí `/shk find titan` en el chat. El menú se abre con los resultados. `/shk find` muestra todos los perfiles. La vista previa presenta vida, movimiento y salto del perfil enfocado. **Reintentar** vuelve a solicitar los recursos sin retirar el NPC activo.

También siguen disponibles los comandos `/shk select 12`, `/shk spawn`, `/shk possess`, `/shk release`, `/shk remove`, `/shk primary`, `/shk secondary`, `/shk special`, `/shk retry`, `/shk fx`, `/shk fly` y `/shk stats`.

En control, ataque principal, secundario y recarga activan tres acciones. El movimiento se ajusta a las velocidades del perfil. Los perfiles voladores entran en vuelo al tomar el control. Saltar sube y agacharse baja. `/shk fly` alterna el vuelo.

El chip espera la confirmación del holograma antes de ocultar al jugador. Al salir restaura el color, el modo de render y la vida previa ajustada por el daño recibido. Para ello necesita permisos de Starfall para modificar la apariencia y la vida del jugador. Si no puede ocultarlo o confirmar el modelo remoto, cancela el control.

Pochitay, headcrab, test human, test nextbot, test 2D y zombie siguen en los índices para conservar sus referencias y números. Quedan ocultos del selector y de `/shk list`.

Los sonidos personalizados se reproducen desde los archivos ya presentes en `sound/` del repositorio. Cada cliente necesita permitir `bass.loadURL` para `raw.githubusercontent.com`. Se limita la cantidad de canales simultáneos. Si falta el permiso o falla la conexión, esos sonidos pueden no escucharse.

## Descargas y límites

El chip solicita `starfall/catalog.json` por HTTP y valida la versión, las rutas, las referencias y la revisión de las recetas antes de usarlo. Mientras tanto conserva los índices incluidos. Si el catálogo falla, sigue usando esos datos.

Para un modelo remoto, el cliente del dueño comprueba si la ruta aparece en su caché. Si no se confirma en 45 segundos, el chip informa el fallo y permite reintentar con `/shk retry`. Los ZIP de materiales siguen usando una espera de 12 segundos porque PAC3 no informa su finalización al chip. La comprobación del modelo no verifica la integridad del ZIP ni confirma que otros clientes tengan todos los recursos.

Para modelos remotos, el servidor usa un cuerpo de apoyo para el NextBot y los clientes intentan mostrar el holograma. La colisión del cuerpo de apoyo puede diferir del modelo visible. La entrada Wire **Ghost** permite ocultar ese cuerpo. Si los permisos o la caché impiden crear el holograma, revisá el cliente antes de activar Ghost.

## Datos y alcance

- `data/balance.txt` contiene los valores nuevos de vida, movimiento, salto y vuelo.
- `data/behaviors.txt` permite ajustar acciones por clase.
- `data/menu_images.txt` relaciona clases con imágenes de `materials/entities`.
- `audit.json` registra la extracción de perfiles.
- `tools/prepare_starfall.js` regenera perfiles y recetas desde el addon.
- `tools/validate_catalog.js` revisa el catálogo y la revisión de recetas. Ejecutá `node tools/validate_catalog.js ..` desde `starfall` para verificar también el SHA-256 de los ZIP del repositorio.
- `tools/update_includes.js` actualiza las declaraciones explícitas de archivos del chip. Si agregás o quitás scripts de `data`, ejecutá `node tools/update_includes.js` desde `starfall`. Usá `node tools/update_includes.js . --check` para comprobarlas sin modificar el archivo.
- `tools/check_includes.js` comprueba las rutas de `require` con el chip ubicado en `skibidi/`, siguiendo la resolución relativa de Starfall. Ejecutá `node tools/check_includes.js` desde `starfall`. Dentro de `data`, usá nombres como `require("profiles.txt")` para cargar archivos vecinos.
- `tools/build_combat_data.js` extrae pistas de acciones, animaciones, facciones y sonidos del Lua original sin ejecutarlo. Para regenerar el índice, ejecutá `node tools/build_combat_data.js <raíz-del-addon> data/combat.txt` desde `starfall`.

La IA, las acciones y los efectos siguen siendo aproximaciones. Los ataques de área y los ataques dirigidos usan reglas adaptadas. Las habilidades particulares, las transformaciones y los proyectiles complejos de DrGBase requieren adaptación individual. Los efectos se reconstruyen con sprites a partir de algunos valores KV2. Los perfiles con recursos ausentes conservan esas limitaciones.

El chip usa permisos normales. `--@superuser` requiere autorización del servidor y cambia `owner()` al mundo, por lo que este puente y el control del jugador necesitarían otro mecanismo de identidad.

El PCF de `npc_drg_skbt_juggernautastrov2` se cambió localmente a `drg_speakerman_upgr_of.pcf`. Sus nombres de sistemas originales no aparecen en el índice de ese PCF, por lo que todavía requieren revisión. Pochitay se conserva.

Para probar, verificá el selector, una descarga y un modelo desde un segundo cliente. Confirmá las conexiones Wire, los permisos, la restauración del jugador y la compilación del E2.

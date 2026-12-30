# Análisis de movimiento de SHKIBIDI

Se inspeccionaron los 150 MDL locales del addon en modo de solo lectura. Son modelos Source IDST v48 y v49. Se leyeron directamente las tablas de huesos, secuencias y animaciones comprimidas. No se generaron SMD ni se modificaron los modelos.

## Resultados

- 60 modelos tienen huesos cuyo nombre sugiere piernas o pies.
- 54 muestran movimiento de piernas y pies en alguna secuencia identificada como caminar.
- 53 muestran ese movimiento en alguna secuencia identificada como correr.
- Se obtuvieron estimaciones para 50 de los 124 perfiles de NPC. Diez perfiles de vuelo conservaron su balance aéreo. Los otros 64 mantuvieron el balance anterior por falta de evidencia suficiente en el modelo seleccionado.

## Archivos

- model_motion.csv resume cada modelo.
- model_motion.json incluye huesos, secuencias, duración, amplitud angular y recorrido de los pies.
- npc_motion_mapping.json relaciona cada perfil con el modelo elegido y su estimación.

## Cómo interpretar las velocidades

Las velocidades usan unidades de Source por segundo a la frecuencia de la animación. Si existe movimiento raíz, se calcula a partir de sus segmentos. Si la secuencia está en el sitio, se estima la velocidad usando el recorrido horizontal del pie respecto de la pelvis y una fase de apoyo supuesta del 60 % del ciclo.

El resultado de una secuencia en el sitio es aproximado. El apoyo real del pie puede ser distinto y algunos modelos usan nombres de huesos poco habituales. La ausencia de evidencia no confirma ausencia de piernas.

El análisis toma la primera mezcla de cada secuencia y no evalúa capas adicionales, cinemática inversa, huesos procedurales ni modelos incluidos. Una secuencia identificada por nombre puede requerir revisión visual.

## Aplicación en Starfall

El chip usa las estimaciones de motion_speeds.txt para el primer modelo indexado de cada perfil. Las estimaciones de confianza media aportan el 65 % del valor y el balance anterior el 35 %. Las de confianza alta usan la velocidad medida. Se aplican límites por categoría definidos en balance.txt. Las excepciones manuales de cada clase tienen prioridad.

Para modelos remotos mostrados mediante hologramas, el chip intenta reproducir las secuencias de caminar y correr con una tasa ajustada a la velocidad elegida. La tasa se limita a 0,15–2. Los modelos montados en el servidor conservan la animación nativa.

## Regeneración

Desde la carpeta Starfall skibidi, ejecutá con Node.js 18 o posterior:

    node tools/analyze_source_models.js "RUTA_DEL_ADDON" "CARPETA_INFORME"
    node tools/build_motion_speeds.js "RUTA_DEL_ADDON" "." "CARPETA_INFORME/model_motion.json"

El segundo comando actualiza data/motion_speeds.txt. Ambos scripts leen los modelos originales sin escribir en ellos.

## Referencias técnicas

- Valve Source SDK, studio.h y bone_setup.cpp del repositorio ValveSoftware/source-sdk-2013.
- Galaco/StudioModel, documentación de las estructuras y la decodificación de animaciones.

La validación visual dentro de Garry’s Mod sigue pendiente.

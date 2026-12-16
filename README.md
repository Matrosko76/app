# Clase Viva

Aplicación nativa para Android e iOS, hecha con React Native y Expo. Los datos se guardan en el propio teléfono.

## Funciones

- Calendario mensual con tareas marcadas por importancia, colores y cuenta atrás.
- Paneles para tareas en proceso, pendientes, entregadas y atrasadas.
- Asignaturas con contador ajustable de clases y faltas, porcentaje y barra visual.
- Recordatorios locales el día de entrega. Android pedirá permiso para mostrar notificaciones.
- Interfaz en español, adaptada a móvil y con navegación inferior.

## Preparar el APK para Android

Hace falta una cuenta gratuita de Expo para compilar en sus servidores. Desde esta carpeta:

```bash
npx eas-cli login
npx eas-cli init
npm run build:apk
```

Al terminar, Expo muestra un enlace para descargar el APK. Descárgalo en el Nothing Phone 3a, ábrelo y permite la instalación cuando Android lo solicite. Para publicar en Google Play, usa el perfil `production`, que genera un Android App Bundle.

Para desarrollo en el teléfono:

```bash
npm install
npx expo start
```

Expo Go sirve para probar la interfaz y el almacenamiento local. Para probar notificaciones en una versión distribuible, instala el APK de `preview`.

## Datos

El identificador Android es `com.claseviva.app`. Las tareas y asignaturas se guardan en AsyncStorage y no se sincronizan entre teléfonos. El código está listo para ampliar el modelo con cuentas y sincronización si más adelante se publica para más estudiantes.

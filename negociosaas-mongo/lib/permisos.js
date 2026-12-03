// Catálogo de permisos del sistema y roles por defecto.
const PERMISOS = {
  'dashboard:ver': 'Ver panel principal',
  'catalogos:ver': 'Ver catálogos (productos, clientes, proveedores...)',
  'catalogos:editar': 'Crear, editar y eliminar en catálogos',
  'inventario:ajustar': 'Agregar stock (entradas de inventario)',
  'ventas:ver': 'Ver ventas',
  'ventas:crear': 'Registrar ventas',
  'rh:ver': 'Ver empleados, asistencia y evaluaciones',
  'rh:gestionar': 'Dar de baja y reactivar empleados de la plantilla',
  'usuarios:gestionar': 'Administrar usuarios',
  'roles:gestionar': 'Administrar roles y permisos',
  'sesiones:ver': 'Ver bitácora de sesiones',
  'sesiones:cerrar': 'Forzar cierre de sesiones',
  'backup:crear': 'Generar y descargar respaldos',
  'sistema:ver': 'Ver estado del sistema (base de datos, servidor, respaldos)',
};

const ROLES_DEFAULT = [
  { _id: 'admin', nombre: 'Administrador', permisos: Object.keys(PERMISOS) },
  {
    _id: 'gerente',
    nombre: 'Gerente',
    permisos: ['dashboard:ver', 'catalogos:ver', 'catalogos:editar', 'inventario:ajustar', 'ventas:ver', 'ventas:crear', 'rh:ver', 'rh:gestionar', 'sesiones:ver', 'backup:crear', 'sistema:ver'],
  },
  { _id: 'empleado', nombre: 'Empleado', permisos: ['dashboard:ver', 'catalogos:ver', 'ventas:ver', 'ventas:crear'] },
];

module.exports = { PERMISOS, ROLES_DEFAULT };

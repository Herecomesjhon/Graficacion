// Definición de catálogos con CRUD genérico.
// tipo: text | email | number | bool | date | ref (referencia a otra colección por _id)
const ENTIDADES = {
  negocios: {
    titulo: 'Sucursales',
    campos: [
      { name: 'nombre', label: 'Nombre', tipo: 'text', requerido: true },
      { name: 'eslogan', label: 'Eslogan', tipo: 'text' },
      { name: 'id_plan', label: 'Plan (id)', tipo: 'number' },
    ],
  },
  categorias: {
    titulo: 'Categorías',
    campos: [{ name: 'nombre', label: 'Nombre', tipo: 'text', requerido: true }],
  },
  productos: {
    titulo: 'Productos',
    campos: [
      { name: 'nombre', label: 'Nombre', tipo: 'text', requerido: true },
      { name: 'id_categoria', label: 'Categoría', tipo: 'ref', ref: 'categorias', copia: 'categoria' },
      { name: 'costo_produccion', label: 'Costo producción', tipo: 'number', requerido: true },
      { name: 'pvp_sugerido', label: 'PVP sugerido', tipo: 'number', requerido: true },
      { name: 'en_seguimiento', label: 'En seguimiento', tipo: 'bool' },
    ],
    columnasExtra: [
      { label: 'Stock', valor: (d) => (d.inventario ? `${d.inventario.stock_actual} (mín ${d.inventario.stock_minimo})` : '—') },
      { label: 'Recetas', valor: (d) => (d.recetas || []).map((r) => r.nombre).join(', ') || '—' },
    ],
  },
  clientes: {
    titulo: 'Clientes',
    campos: [
      { name: 'nombre', label: 'Nombre', tipo: 'text', requerido: true },
      { name: 'apellido', label: 'Apellido', tipo: 'text', requerido: true },
      { name: 'rfc', label: 'RFC', tipo: 'text', requerido: true },
      { name: 'tel', label: 'Teléfono', tipo: 'text' },
      { name: 'correo', label: 'Correo', tipo: 'email' },
      { name: 'direccion', label: 'Dirección', tipo: 'text' },
    ],
  },
  proveedores: {
    titulo: 'Proveedores',
    campos: [
      { name: 'nombre', label: 'Nombre', tipo: 'text', requerido: true },
      { name: 'tel', label: 'Teléfono', tipo: 'text' },
      { name: 'correo', label: 'Correo', tipo: 'email' },
    ],
  },
  insumos: {
    titulo: 'Insumos',
    campos: [
      { name: 'nombre', label: 'Nombre', tipo: 'text', requerido: true },
      { name: 'id_proveedor', label: 'Proveedor', tipo: 'ref', ref: 'proveedores', copia: 'proveedor' },
      { name: 'unidad', label: 'Unidad', tipo: 'text', requerido: true },
      { name: 'stock_insumo', label: 'Stock', tipo: 'number', requerido: true },
      { name: 'costo_unitario', label: 'Costo unitario', tipo: 'number', requerido: true },
    ],
  },
  pedidos_insumo: {
    titulo: 'Pedidos de insumo',
    campos: [
      { name: 'id_proveedor', label: 'Proveedor', tipo: 'ref', ref: 'proveedores', copia: 'proveedor' },
      { name: 'fecha', label: 'Fecha', tipo: 'date', requerido: true },
      { name: 'estado', label: 'Estado', tipo: 'text', requerido: true },
      { name: 'total', label: 'Total', tipo: 'number', requerido: true },
    ],
  },
};

function parseCampo(campo, valor) {
  if (campo.tipo === 'bool') return valor === 'on' || valor === 'true';
  if (valor === undefined || valor === null || String(valor).trim() === '') return null;
  const v = String(valor).trim();
  switch (campo.tipo) {
    case 'number':
    case 'ref': {
      const n = Number(v);
      if (Number.isNaN(n)) throw new Error(`"${campo.label}" debe ser numérico`);
      return n;
    }
    case 'date': {
      const d = new Date(`${v}T00:00:00Z`);
      if (Number.isNaN(d.getTime())) throw new Error(`"${campo.label}" no es una fecha válida`);
      return d;
    }
    default:
      return v.slice(0, 200);
  }
}

module.exports = { ENTIDADES, parseCampo };

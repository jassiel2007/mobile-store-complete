import React, { useEffect, useState } from 'react'
import { Routes, Route, Link, useNavigate, useSearchParams } from 'react-router-dom'

const API = import.meta.env.VITE_API_BASE || 'http://localhost:4000/api'

async function api(path, opts={}){
  const res = await fetch(API + path, opts)
  return res.json()
}

export default function App(){
  return (
    <div className="min-h-screen p-4 max-w-6xl mx-auto">
      <Header />
      <Routes>
        <Route path="/" element={<Home/>} />
        <Route path="/cart" element={<Cart/>} />
        <Route path="/success" element={<Success/>} />
        <Route path="/admin" element={<Admin/>} />
      </Routes>
    </div>
  )
}

function Header(){
  return (
    <header className="flex items-center justify-between">
      <h1 className="text-2xl font-bold"><Link to="/">Tienda Móviles</Link></h1>
      <nav className="flex gap-3">
        <Link to="/">Productos</Link>
        <Link to="/cart">Carrito</Link>
        <Link to="/admin">Admin</Link>
      </nav>
    </header>
  )
}

function Home(){
  const [products, setProducts] = useState([])
  useEffect(()=>{ api('/products').then(setProducts) },[])
  return (
    <main className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {products.map(p=> (
        <div key={p.id} className="bg-white p-3 rounded shadow">
          <img src={p.img} className="h-40 w-full object-cover rounded"/>
          <h3 className="font-semibold mt-2">{p.name}</h3>
          <div className="text-sm text-gray-600">{p.brand} • {p.specs.join(' • ')}</div>
          <div className="mt-2 flex items-center justify-between">
            <div className="font-bold">${p.price}</div>
            <AddButton product={p} />
          </div>
        </div>
      ))}
    </main>
  )
}

function AddButton({ product }){
  const [cart, setCart] = useState(()=>{
    try{ return JSON.parse(localStorage.getItem('cart')||'[]') }catch{return []}
  })
  function add(){
    const found = cart.find(i=> i.id===product.id)
    let next;
    if(found) next = cart.map(i=> i.id===product.id ? {...i, qty: Math.min(i.qty+1, product.stock)} : i)
    else next = [...cart, { id: product.id, name: product.name, price: product.price, qty: 1, img: product.img }]
    setCart(next); localStorage.setItem('cart', JSON.stringify(next)); alert('Añadido al carrito')
  }
  return <button className="px-3 py-1 rounded border" onClick={add}>Añadir</button>
}

function Cart(){
  const [cart, setCart] = useState(()=>{
    try{ return JSON.parse(localStorage.getItem('cart')||'[]') }catch{return []}
  })
  const navigate = useNavigate()
  function update(id, qty){
    const next = cart.map(i=> i.id===id? {...i, qty: Math.max(1, qty)}:i)
    setCart(next); localStorage.setItem('cart', JSON.stringify(next))
  }
  function remove(id){
    const next = cart.filter(i=> i.id!==id)
    setCart(next); localStorage.setItem('cart', JSON.stringify(next))
  }
  const subtotal = cart.reduce((s,i)=> s + i.price * i.qty, 0)
  const shipping = subtotal>0? 9.99:0
  const total = +(subtotal + shipping).toFixed(2)

  async function goStripe(){
    const name = prompt('Nombre para la orden') || ''
    const email = prompt('Email') || ''
    const address = prompt('Dirección') || ''
    const payload = { cart: cart.map(i=> ({id:i.id, qty:i.qty})), customer: { name, email, address } }
    const res = await fetch((import.meta.env.VITE_API_BASE || 'http://localhost:4000') + '/api/checkout/create-session', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify(payload)
    }).then(r=>r.json())
    if(res.error) return alert('Error: '+res.error)
    // redirect to stripe checkout
    window.location.href = res.url
  }

  return (
    <div className="mt-6 bg-white p-4 rounded shadow">
      <h2 className="font-semibold">Carrito</h2>
      {cart.length===0? <div className="text-sm text-gray-500">Vacío</div> : (
        <div className="space-y-2">
          {cart.map(i=> (
            <div key={i.id} className="flex items-center gap-2">
              <img src={i.img} className="w-16 h-16 object-cover rounded"/>
              <div className="flex-1">
                <div className="text-sm">{i.name}</div>
                <div className="text-xs text-gray-500">${i.price} • qty: <input type="number" value={i.qty} onChange={e=> update(i.id, Number(e.target.value))} className="w-20 ml-1 border rounded px-1" /></div>
              </div>
              <div className="font-medium">${(i.price*i.qty).toFixed(2)}</div>
              <button className="text-red-500" onClick={()=> remove(i.id)}>Eliminar</button>
            </div>
          ))}
          <div className="mt-3">
            <div className="flex justify-between"><span>Subtotal</span><strong>${subtotal.toFixed(2)}</strong></div>
            <div className="flex justify-between"><span>Envío</span><strong>${shipping.toFixed(2)}</strong></div>
            <div className="flex justify-between mt-2 text-lg"><span>Total</span><strong>${total.toFixed(2)}</strong></div>
            <div className="mt-3 flex gap-2">
              <button className="px-3 py-2 rounded bg-indigo-600 text-white" onClick={goStripe}>Pagar con Stripe</button>
              <button className="px-3 py-2 rounded border" onClick={()=> { localStorage.removeItem('cart'); setCart([]) }}>Vaciar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Success(){
  const [searchParams] = useSearchParams()
  const sessionId = searchParams.get('session_id')
  const [status, setStatus] = useState('confirmando...')

  useEffect(()=>{
    if(!sessionId) { setStatus('no session id'); return }
    (async ()=>{
      const res = await fetch((import.meta.env.VITE_API_BASE || 'http://localhost:4000') + '/api/checkout/confirm', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ sessionId })
      }).then(r=>r.json())
      if(res.ok) { setStatus('Pago confirmado. Gracias!'); localStorage.removeItem('cart') }
      else setStatus('Error: '+(res.error||''))
    })()
  },[sessionId])

  return <div className="mt-6 bg-white p-4 rounded shadow">{status}</div>
}

function Admin(){
  const [token, setToken] = useState(localStorage.getItem('adminToken')||'')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [products, setProducts] = useState([])
  const [orders, setOrders] = useState([])
  const [p, setP] = useState({id:'', name:'', brand:'', price:0, stock:10, img:'', specs:[]})

  useEffect(()=> loadProducts(), [])

  async function loadProducts(){
    const res = await api('/products'); setProducts(res)
  }

  async function login(){
    const res = await fetch((import.meta.env.VITE_API_BASE || 'http://localhost:4000') + '/api/auth/login', {
      method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({email, password})
    }).then(r=>r.json())
    if(res.token){ localStorage.setItem('adminToken', res.token); setToken(res.token); alert('Logged'); loadOrders(res.token) }
    else alert('Error: '+(res.error||''))
  }

  async function loadOrders(tkn){
    const res = await fetch((import.meta.env.VITE_API_BASE || 'http://localhost:4000') + '/api/admin/orders', {
      headers: {'Authorization': 'Bearer ' + (tkn||token)}
    }).then(r=>r.json())
    if(res.error) return alert('No autorizado')
    setOrders(res)
  }

  async function createProduct(){
    const body = {...p, specs: p.specs||[]}
    const res = await fetch((import.meta.env.VITE_API_BASE || 'http://localhost:4000') + '/api/admin/products', {
      method:'POST', headers: {'Content-Type':'application/json', 'Authorization': 'Bearer ' + token},
      body: JSON.stringify(body)
    }).then(r=>r.json())
    if(res.ok){ alert('Creado'); loadProducts() } else alert('Error: '+(res.error||''))
  }

  async function deleteProduct(id){
    if(!confirm('Eliminar?')) return
    const res = await fetch((import.meta.env.VITE_API_BASE || 'http://localhost:4000') + '/api/admin/products/' + id, {
      method:'DELETE', headers: {'Authorization': 'Bearer ' + token}
    }).then(r=>r.json())
    if(res.ok){ alert('Eliminado'); loadProducts() } else alert('Error')
  }

  return (
    <div className="mt-6 grid grid-cols-1 gap-4">
      {!token? (
        <div className="bg-white p-4 rounded shadow w-full max-w-md">
          <h3 className="font-semibold">Admin Login</h3>
          <input className="w-full border rounded px-2 py-1 mt-2" placeholder="email" value={email} onChange={e=> setEmail(e.target.value)}/>
          <input type="password" className="w-full border rounded px-2 py-1 mt-2" placeholder="password" value={password} onChange={e=> setPassword(e.target.value)}/>
          <div className="mt-2 flex gap-2">
            <button className="px-3 py-2 rounded bg-indigo-600 text-white" onClick={login}>Entrar</button>
            <button className="px-3 py-2 rounded border" onClick={()=> { setEmail('admin@example.com'); setPassword('admin-secret') }}>Autocompletar</button>
          </div>
        </div>
      ) : (
        <div className="bg-white p-4 rounded shadow">
          <h3 className="font-semibold">Admin Panel</h3>
          <div className="mt-2">
            <h4 className="font-medium">Crear producto</h4>
            <input className="w-full border rounded px-2 py-1 mt-1" placeholder="ID" value={p.id} onChange={e=> setP({...p,id:e.target.value})}/>
            <input className="w-full border rounded px-2 py-1 mt-1" placeholder="Nombre" value={p.name} onChange={e=> setP({...p,name:e.target.value})}/>
            <input className="w-full border rounded px-2 py-1 mt-1" placeholder="Marca" value={p.brand} onChange={e=> setP({...p,brand:e.target.value})}/>
            <input className="w-full border rounded px-2 py-1 mt-1" placeholder="Precio" value={p.price} onChange={e=> setP({...p,price:Number(e.target.value)})}/>
            <input className="w-full border rounded px-2 py-1 mt-1" placeholder="Stock" value={p.stock} onChange={e=> setP({...p,stock:Number(e.target.value)})}/>
            <input className="w-full border rounded px-2 py-1 mt-1" placeholder="Imagen URL" value={p.img} onChange={e=> setP({...p,img:e.target.value})}/>
            <div className="mt-2 flex gap-2">
              <button className="px-3 py-2 rounded bg-green-600 text-white" onClick={createProduct}>Crear</button>
              <button className="px-3 py-2 rounded border" onClick={()=> loadOrders()}>Cargar órdenes</button>
            </div>

            <div className="mt-4">
              <h4 className="font-medium">Productos</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                {products.map(q=> (
                  <div key={q.id} className="border p-2 rounded flex items-center justify-between">
                    <div><div className="font-medium">{q.name}</div><div className="text-xs">{q.brand} • ${q.price}</div></div>
                    <div className="flex flex-col gap-1"><button className="text-red-500" onClick={()=> deleteProduct(q.id)}>Eliminar</button></div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <h4 className="font-medium">Órdenes</h4>
              {orders.length===0? <div className="text-sm text-gray-500">Sin órdenes</div> : (
                <div className="space-y-2 max-h-64 overflow-auto mt-2">
                  {orders.map(o=> (
                    <div key={o.id} className="border p-2 rounded">
                      <div className="text-sm font-medium">#{o.id} — {o.name} — ${o.total}</div>
                      <div className="text-xs text-gray-600">{o.created_at}</div>
                      <div className="mt-1 text-xs">{o.items.map(it=> <div key={it.id}>{it.name} x{it.qty}</div>)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

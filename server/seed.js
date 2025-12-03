import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database(path.join(__dirname, 'store.db'));

const products = [
  {
    id: 'p1',
    name: 'Aurora X1',
    brand: 'Aurora',
    price: 699,
    rating: 4.6,
    stock: 12,
    img: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=800&q=60&auto=format&fit=crop',
    specs: ['6.5" OLED', '8GB RAM', '256GB'],
    featured: 1
  },
  {
    id: 'p2',
    name: 'Nova Mini',
    brand: 'NOVA',
    price: 349,
    rating: 4.2,
    stock: 30,
    img: 'https://images.unsplash.com/photo-1510557880182-3d4d3b3b9d0b?w=800&q=60&auto=format&fit=crop',
    specs: ['6.1" LCD', '4GB RAM', '128GB'],
    featured: 0
  },
  {
    id: 'p3',
    name: 'Titan Pro',
    brand: 'Titan',
    price: 1099,
    rating: 4.9,
    stock: 5,
    img: 'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?w=800&q=60&auto=format&fit=crop',
    specs: ['6.8" AMOLED', '12GB RAM', '512GB'],
    featured: 1
  },
  {
    id: 'p4',
    name: 'EcoPhone 2',
    brand: 'GreenTech',
    price: 199,
    rating: 3.9,
    stock: 50,
    img: 'https://images.unsplash.com/photo-1510552776732-41a1a1b4f6c1?w=800&q=60&auto=format&fit=crop',
    specs: ['5.8" LCD', '3GB RAM', '64GB'],
    featured: 0
  }
];

const insert = db.prepare('INSERT OR REPLACE INTO products (id,name,brand,price,rating,stock,img,specs,featured) VALUES (?,?,?,?,?,?,?,?,?)');
for (const p of products) {
  insert.run(p.id,p.name,p.brand,p.price,p.rating,p.stock,p.img,JSON.stringify(p.specs),p.featured);
}
console.log('Seed completed');

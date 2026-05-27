# Village Mangoes — Product Roadmap

Your vision is a full **mango booking & delivery platform** with a **User App** and **Admin Panel**. Below is what exists today and what to build next.

## Already built

### User storefront (`frontend/` — port 3000)
| Feature | Status |
|--------|--------|
| Browse mango varieties (cards, images, prices) | Done |
| Product detail pages | Done |
| Cart & checkout (contact, delivery location, address) | Done |
| Online payment (Razorpay) + Cash on Delivery | Done |
| Login / signup | Done |
| Order success page with full details | Done |
| Track order by ID (`order-status.html`) | Done |
| My order history (`my-orders.html`) | Done |

### Admin panel (`/mango/admin/` — code in `frontend/admin/`)
| Feature | Status |
|--------|--------|
| Secure admin login | Done |
| Dashboard: total orders, **today's bookings**, **today's revenue**, **total earnings**, pending count | Done |
| Products: add / edit / delete, images, weight tiers | Done |
| Coupons & discounts | Done |
| Delivery locations | Done |
| Site banner & shipping settings | Done |
| Orders list with customer name, phone, address, items | Done |
| Update order status (Pending → Confirmed → Packed → Out for delivery → Delivered) | Done |
| Print invoice / bill (browser print) | Done |

### Backend (`backend/` — port 5002)
| Feature | Status |
|--------|--------|
| PostgreSQL + Prisma | Done |
| Catalog, payments, admin APIs | Done |

---

## Recommended next phases

### Phase 2 — Inventory & stock
- [ ] `stock_qty` on products (schema migration)
- [ ] Mark out-of-stock on storefront
- [ ] Low-stock alerts on admin dashboard
- [ ] Auto-disable product when stock = 0

### Phase 3 — Analytics & reports
- [ ] Daily / weekly / monthly sales charts
- [ ] Export orders CSV
- [ ] Revenue by mango variety
- [ ] Top customers

### Phase 4 — Offers & marketing
- [ ] Homepage banner carousel (admin-managed)
- [ ] Featured / seasonal categories
- [ ] Push notifications (Firebase or web push)
- [ ] SMS/WhatsApp order updates

### Phase 5 — Operations
- [ ] Customer support tickets in admin
- [ ] PDF invoice download (server-generated)
- [ ] Delivery partner assignment
- [ ] Admin roles (staff vs super-admin)

### Phase 6 — Mobile & scale
- [ ] PWA (installable app, offline cart draft)
- [ ] React Native or Flutter app (optional)
- [ ] Image CDN for faster loading
- [ ] Rate limiting & proper user JWT auth

---

## Run locally

```bash
# Terminal 1 — API
cd backend && npm start

# Terminal 2 — Store
cd frontend && npm start

# Terminal 3 — Admin
cd admin && npm start
```

- Store: http://localhost:3000  
- Admin: http://localhost:3001 (create users with `npm run admin:create` in `backend/`)  
- API: http://localhost:5002  

Use a normal browser (Chrome/Safari), not the IDE preview, so login/session works across pages.

---

## Checkout layout fix

The checkout form was squeezed into the narrow right column because notices and the form were separate grid children. They are now wrapped in `.checkout-layout__main` so the form uses the full left column beside the order summary.

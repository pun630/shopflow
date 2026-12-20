# ShopFlow — Store and Order Management

ShopFlow is a runnable full-stack shop demo. Customers can browse products, filter by category, add items to a cart, place orders, and track their status. Staff can add products, update stock, and manage orders. The API validates stock during checkout and restricts staff actions to staff accounts.

![Screenshot of the ShopFlow home page with the woodland shopkeeper and six popular products](demo/preview.png)

## For reviewers: run the project

GitHub hosts the source code; it does not run the web app. To try ShopFlow locally, install and start [Docker Desktop](https://www.docker.com/products/docker-desktop/), then run:

```bash
git clone https://github.com/pun630/shopflow.git
cd shopflow
docker compose up --build
```

Keep that terminal open while the services are running. The first startup can take a few minutes as Docker downloads the required images.

| Service | Address |
|---|---|
| ShopFlow website | [http://localhost:3000](http://localhost:3000) |
| Product API | [http://localhost:8000/api/products/](http://localhost:8000/api/products/) |

### What to try

1. On the home page, browse the popular products.
2. Open **Shop** to view the catalog and filter products by category. **New in** shows 10 products; **Bestsellers** shows 5.
3. Create a customer account, add products to the cart, check out, and view the order under **Orders**.
4. To try staff tools, open a second terminal while Docker is running and create a staff account:

   ```bash
   docker compose exec api python manage.py createsuperuser
   ```

   Sign in with that account to manage products, stock, and order status.

To stop the app, press `Ctrl+C` in the Docker terminal and run `docker compose down`. The database is stored in a Docker volume so orders and accounts persist on that computer. `docker compose down -v` deletes that local database.

## Live demo

| Service | Public address |
|---|---|
| ShopFlow website | [https://shopflow-silk.vercel.app](https://shopflow-silk.vercel.app) |
| Product API | [https://shopflow-api-15fd.onrender.com/api/products/](https://shopflow-api-15fd.onrender.com/api/products/) |

The frontend is deployed from `frontend/` to Vercel Hobby. The Django API is deployed from `backend/` to Render Free and uses PostgreSQL on Neon Free. The Vercel project is in the signed-in personal Hobby scope; Render shows the owner's one-member personal workspace; the Neon Free organization contains only the account owner. The GitHub integration was restricted to `pun630/shopflow`.

No paid plan, paid add-on, custom domain, or billing method was added for this deployment. It costs $0 while usage stays within the providers' free allowances. Render Free sleeps after 15 minutes without traffic, so the first API request after idle can take 50 seconds or more. The static site and product photos load from Vercel; the 14 large product PNGs were converted to visually equivalent WebP files, reducing their combined size by 93%. The checkout is a demo flow and does not collect payment.

To recreate the deployment, create a Neon Free project, then create a Render Blueprint from this repository and apply `render.yaml`. Set the Neon connection string as Render's `DATABASE_URL` and keep `DJANGO_SECRET_KEY` in Render environment variables. Import the repository into Vercel with `frontend` as the root and set `NEXT_PUBLIC_API_URL` to `https://shopflow-api-15fd.onrender.com/api`. Never commit connection strings, passwords, or production secrets. Vercel production and preview domains ending in `.vercel.app` are allowed for CORS and CSRF checks.

Render Free does not provide Web Shell or one-off jobs. Customer registration and ordering work publicly, and staff-only writes are protected by the API, but a staff account must be provisioned through a trusted admin process before staff can use the production product-management tools. Do not grant staff access to an account that should remain a customer.

## Main features

- 20 demo products across Decor, Lighting, Textiles, Storage, Kitchen, and Stationery.
- Persistent cart with per-product quantity controls.
- Customer registration, checkout, and order history.
- Staff-only product, stock, and order management.
- REST API built with Django REST Framework and PostgreSQL.

## Main API routes

| Method | Route | Who can use it | What it does |
|---|---|---|---|
| GET | `/api/products/` | Anyone | List active products |
| POST | `/api/products/` | Staff | Add a product |
| POST | `/api/auth/register/` | Anyone | Create a customer account |
| POST | `/api/auth/login/` | Anyone | Get an API token |
| POST | `/api/orders/` | Signed-in user | Place an order and reserve stock |
| GET | `/api/orders/` | Signed-in user | See own orders; staff see all |
| PATCH | `/api/orders/{id}/` | Staff | Change order status |

## Run backend tests

```bash
docker compose exec api python manage.py test shop
```

The four tests passed during deployment verification. They cover order creation, stock reduction, customer order visibility, staff stock updates, and the rule that customers cannot change order status. The live site was also checked for the 10 application routes, account registration and login, catalog loading, cart checkout, stock reduction, order history, and CORS from the Vercel domain.

## Demo capture

Use `demo/recording-guide.md` to record a short real screen demo after starting the app. Suggested flow: sign in as customer → add products → place an order → sign in as staff → move the order to `shipped` → return to customer order history.

## Tech used

Next.js + TypeScript · Django REST Framework · PostgreSQL · Docker Compose

## Source code

The source code is available at [github.com/pun630/shopflow](https://github.com/pun630/shopflow).

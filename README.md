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

## Deploy a free public demo

The production demo can run on the free Vercel Hobby, Render Free, and Neon Free plans. Those plans have usage limits. Render's free web service sleeps after 15 idle minutes, and Neon keeps PostgreSQL data independently of service restarts. Use this setup for a personal, non-commercial demo within each provider's free-plan terms.

1. Create a free PostgreSQL project on [Neon](https://neon.com/) and copy its connection string. The app enforces SSL for `DATABASE_URL`.
2. In [Render](https://render.com/), create a Blueprint from this repository and apply `render.yaml`. Enter the Neon connection string for `DATABASE_URL` when prompted. Render runs migrations and the idempotent product seed command on startup.
3. In [Vercel](https://vercel.com/), import the same repository, set the root directory to `frontend`, and set `NEXT_PUBLIC_API_URL` to `https://<your-render-service>.onrender.com/api` for Production. Deploy the frontend after the Render API is live.
4. Open the Vercel site over HTTPS and confirm it can load the seeded catalog. Vercel production and preview domains ending in `.vercel.app` are allowed for cross-origin API requests and CSRF checks.

Keep `DJANGO_SECRET_KEY` and `DATABASE_URL` in Render environment variables. Do not commit service credentials or production secrets. Deployments and builds are subject to provider limits. Avoid adding a payment method to keep this setup from incurring usage-based charges.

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

The tests cover order creation, stock reduction, customer order visibility, staff stock updates, and the rule that customers cannot change order status. Tests are included but were not run while preparing this project.

## Demo capture

Use `demo/recording-guide.md` to record a short real screen demo after starting the app. Suggested flow: sign in as customer → add products → place an order → sign in as staff → move the order to `shipped` → return to customer order history.

## Tech used

Next.js + TypeScript · Django REST Framework · PostgreSQL · Docker Compose

## Source code

The source code is available at [github.com/pun630/shopflow](https://github.com/pun630/shopflow).

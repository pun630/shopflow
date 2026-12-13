# ShopFlow — Store and Order Management

A small full-stack shop demo: customers browse products, build a cart, place orders, and track status. Staff can add products, adjust stock, and update order status. The API checks stock inside a database transaction and only lets staff update inventory and order status.

This illustrative UI preview shows the layout; it is not a screenshot of a running instance.

![ShopFlow interface preview](demo/preview.svg)

## Run locally with Docker

1. Install Docker Desktop and start it.
2. In Terminal, open this folder and run:

   ```bash
   docker compose up --build
   ```

3. Open [http://localhost:3000](http://localhost:3000). The API is at [http://localhost:8000/api/products/](http://localhost:8000/api/products/).
4. In another Terminal window, create a staff account:

   ```bash
   docker compose exec api python manage.py createsuperuser
   ```

5. Sign up as a customer in the app. Sign in with the staff account to see product and order controls.

The first run may take a few minutes while Docker downloads images and installs packages. API data is stored in the `shopflow_db` Docker volume. `docker compose down -v` removes that local data.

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

## Publish to GitHub

Create an empty GitHub repository named `shopflow` and run these commands in this folder:

```bash
git init
git add .
git commit -m "Build ShopFlow portfolio app"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/shopflow.git
git push -u origin main
```

from decimal import Decimal
from django.core.management.base import BaseCommand
from shop.models import Product

class Command(BaseCommand):
    help = "Add the ShopFlow demo catalog."
    def handle(self, *args, **options):
        products = [
            # Decor
            ("Olive Stoneware Vase", "Hand-finished ceramic with a quiet, sculptural shape.", "Decor", "48.00", 12),
            ("Sculpted Bud Vase", "A softly rounded stoneware vase for a single stem or small branch.", "Decor", "32.00", 15),
            ("Hand-thrown Planter", "A tactile olive-glazed planter with a saucer for leafy corners.", "Decor", "44.00", 10),
            ("Petal Candle Holder", "A small ceramic candle holder with a petal-shaped rim.", "Decor", "26.00", 18),
            # Lighting
            ("Arc Table Lamp", "Warm ambient light with a brushed metal finish.", "Lighting", "125.00", 8),
            ("Lantern Bedside Light", "A compact table light with a linen shade and warm brass base.", "Lighting", "89.00", 7),
            ("Brass Wall Sconce", "A simple wall light with a softly curved arm and warm finish.", "Lighting", "112.00", 6),
            # Textiles
            ("Everyday Linen Throw", "Soft washed linen for a chair, sofa, or afternoon nap.", "Textiles", "86.00", 16),
            ("Waffle Cotton Cushion Cover", "A soft cotton cushion cover with a relaxed woven texture.", "Textiles", "38.00", 20),
            ("Olive Stripe Table Runner", "A natural cotton runner finished with a quiet olive stripe.", "Textiles", "46.00", 13),
            # Storage
            ("Maple Desk Tray", "A tidy landing place for keys, notes, and small essentials.", "Storage", "34.00", 20),
            ("Woven Market Basket", "A sturdy handwoven basket for everyday shopping and storage.", "Storage", "58.00", 9),
            ("Oak Keepsake Box", "A smooth oak box for small mementos and desk essentials.", "Storage", "52.00", 11),
            # Kitchen
            ("Ridge Glass Set", "Four clear glasses with a subtle hand-pressed edge.", "Kitchen", "42.00", 10),
            ("Hand-glazed Mug Pair", "Two comfortable stoneware mugs in a soft cream glaze.", "Kitchen", "36.00", 14),
            ("Maple Serving Board", "A rounded maple board for serving, slicing, and sharing.", "Kitchen", "49.00", 12),
            ("Stoneware Breakfast Bowl", "A gently curved bowl made for slow mornings and simple meals.", "Kitchen", "28.00", 16),
            # Stationery
            ("Field Notes Journal", "A durable clothbound notebook with 160 blank pages.", "Stationery", "22.00", 30),
            ("Weekly Desk Planner", "An undated weekly planner with room for lists and small plans.", "Stationery", "18.00", 25),
            ("Brass Click Pen", "A balanced brass pen with a smooth, dependable click action.", "Stationery", "24.00", 17),
        ]
        for name, description, category, price, stock in products:
            Product.objects.get_or_create(name=name, defaults={"description": description, "category": category, "price": Decimal(price), "stock": stock})
        self.stdout.write(self.style.SUCCESS("Example products are ready."))

import { gradients } from "../../theme/colors";

export const mockHero = [
  {
    id: "1",
    house: true,
    brand: "Zipp Salon",
    tag: "First booking? Get 20% OFF",
    cta: "Book Now",
    colors: gradients.brand || ["#1B1B1B", "#2A2A2A"],
  },
  {
    id: "2",
    house: false,
    brand: "Premium Hair & Spa",
    tag: "Top rated stylists near you",
    cta: "Explore Salons",
    colors: gradients.warm || ["#8B1D3A", "#C2410C"],
  },
];

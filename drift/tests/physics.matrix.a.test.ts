import { CARS } from "../src/data/cars";
import { defineNanMatrix } from "./nanMatrix";

defineNanMatrix(CARS.slice(0, Math.ceil(CARS.length / 2)), "первая половина машин");

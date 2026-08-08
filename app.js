console.log("rreryrtyr  ryryrt yr r r ty", "X XX XXX XXXX XXXXX");
const vocales = "aeiou"
const consonantes = "bcdfghjklmnñpqrstvwxyz"
const cases = ["PALABRA", "ARTICULO", "CONJUNCION"]
const largosPalabra = [2, 3, 3, 4, 5]
const largosConjuncion = [1, 2]
const pShapes = ["CONSONANTE_VOCAL", "VOCAL_CONSONANTE", "CONSONANTE_CONSONANTE"]
const cShapes = ["CONSONANTE_VOCAL", "VOCAL_CONSONANTE", "CONSONANTE_CONSONANTE"]
const randInt = (max, min = 0) => {
    return min + Math.floor((max - min) * Math.random())
}

const randomPalabra = () => {
    const peso = largosPalabra[randInt(largosPalabra.length)]
    let result = ""
    for (let i = 0; i < peso; i++) {
        const shape = randInt(4)
        switch (shape) {
            case 0:
                result = result.concat(vocales[randInt(5)])
                result = result.concat(consonantes[randInt(22)])
                break;
            case 1:
                result = result.concat(consonantes[randInt(22)])
                result = result.concat(vocales[randInt(5)])
                break;
            case 2:
                result = result.concat(consonantes[randInt(22)])
                result = result.concat(vocales[randInt(5)])
                result = result.concat(consonantes[randInt(22)])
                break;
            case 3:
            default:
                result = result.concat(vocales[randInt(5)])
                result = result.concat(consonantes[randInt(22)])
                result = result.concat(vocales[randInt(5)])
                break;
        }
    }
    return result
}

const randomConjuncion = () => {
    let result = ""
    const shape = randInt(3)
    switch (shape) {
        case 0:
            result = result.concat(vocales[randInt(5)])
            result = result.concat(consonantes[randInt(22)])
            break;
        case 1:
            result = result.concat(consonantes[randInt(22)])
            result = result.concat(vocales[randInt(5)])
            break;
        case 2:
            result = result.concat(vocales[randInt(5)])
            result = result.concat(consonantes[randInt(22)])
            result = result.concat(vocales[randInt(5)])
            break;
        case 3:
        default:
            result = result.concat(consonantes[randInt(22)])
            result = result.concat(vocales[randInt(5)])
            result = result.concat(consonantes[randInt(22)])
            break;
    }
    return result
}

const parrafo = (numPalabras) => {
    let texto = ""

    for (let i = 0; i < numPalabras; i++) {
        const wordCase = cases[Math.floor(3 * Math.random())]
        switch (wordCase) {
            case "PALABRA":
                texto = texto.concat(randomPalabra());
                break;
            case "ARTICULO":
                texto = texto.concat(randomConjuncion());
                break;
            case "CONJUNCION":
                texto = texto.concat(randomConjuncion());
                break;
            default:
                texto = texto.concat(randomConjuncion());
                break;
        }
        (numPalabras > (i + 1)) ? texto = texto.concat(" ") : texto = texto.concat(".");
    }

    return texto
}

const numPalabras = 7

console.log(parrafo(numPalabras));

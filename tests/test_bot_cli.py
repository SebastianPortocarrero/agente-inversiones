import subprocess
import sys
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CLI = RAIZ / "bot" / "quipu_cli.py"


def run_cli(*args):
    return subprocess.run(
        [sys.executable, str(CLI), *args],
        cwd=RAIZ,
        capture_output=True,
        text=True,
    )


class TestQuipuBotCLI(unittest.TestCase):
    def test_resumen(self):
        r = run_cli("resumen")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("RESUMEN BOLSA DE VALORES DE LIMA", r.stdout)
        self.assertIn("ÍNDICES BVL", r.stdout)
        self.assertNotIn("N/Dx", r.stdout)

    def test_oportunidades_mix_diversificado(self):
        r = run_cli("oportunidades", "--estrategia", "mix")
        self.assertEqual(r.returncode, 0, r.stderr)
        for sec in ("1) VALUE", "2) DIVIDENDOS", "3) CALIDAD", "4) CASTIGADAS"):
            self.assertIn(sec, r.stdout)
        # Asegura que el mix no muestre solo Mineras
        self.assertTrue(
            any(s in r.stdout for s in ("[Diversas]", "[Industriales]", "[Bancos Y Financieras]", "[Servicios Públicos]", "[Seguros]")),
            "El mix debería diversificar fuera de Mineras",
        )

    def test_empresa_industrial_y_banco(self):
        r1 = run_cli("empresa", "ferreycorp")
        self.assertEqual(r1.returncode, 0, r1.stderr)
        self.assertIn("FERREYC1", r1.stdout)
        self.assertIn("EVOLUCIÓN FINANCIERA", r1.stdout)

        r2 = run_cli("empresa", "BAP")
        self.assertEqual(r2.returncode, 0, r2.stderr)
        self.assertIn("Bancos Y Financieras", r2.stdout)
        self.assertIn("Morosidad", r2.stdout)

    def test_comparar_buscar_glosario(self):
        r1 = run_cli("comparar", "BAP", "IFS", "BBVAC1")
        self.assertEqual(r1.returncode, 0, r1.stderr)
        self.assertIn("COMPARATIVA QUIPU BVL", r1.stdout)

        r2 = run_cli("buscar", "cemento")
        self.assertEqual(r2.returncode, 0, r2.stderr)
        self.assertIn("CPACASC1", r2.stdout)

        r3 = run_cli("glosario", "wacc")
        self.assertEqual(r3.returncode, 0, r3.stderr)
        self.assertIn("WACC", r3.stdout)


if __name__ == "__main__":
    unittest.main()

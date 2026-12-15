package enrich

import (
	"os"
	"testing"

	"github.com/alifsuryadi/telisik/db"
)

func TestMain(m *testing.M) {
	db.SuffixTestDatabase("enrich")
	os.Exit(m.Run())
}

from app.core.config import Settings
from app.cli.seed_demo import seed
import pytest

@pytest.mark.parametrize("env,host,db",[
    ("production","127.0.0.1","intersphere_demo"),
    ("development","remote.example.com","intersphere_demo"),
    ("development","127.0.0.1","intersphere"),
    ("test","127.0.0.1","intersphere_ci"),
])
def test_demo_seed_refuses_other_databases(env,host,db):
    settings=Settings(_env_file=None,app_env=env,postgres_host=host,postgres_db=db)
    with pytest.raises(RuntimeError,match="isolated intersphere_demo"):
        seed(None,settings,"random-demo-admin-password","random-demo-intern-password")

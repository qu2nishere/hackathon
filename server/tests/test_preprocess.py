from app.services.preprocess import clean_text, remove_diacritics


def test_mask_and_teencode():
    out = clean_text("Ck gấp 2tr vào stk 0123456789 nha, link abc.xyz/login")
    assert "moneytoken" in out and "accounttoken" in out and "urltoken" in out
    assert "chuyển khoản" in out and "số tài khoản" in out


def test_remove_diacritics():
    assert remove_diacritics("Đặt cọc") == "Dat coc"
